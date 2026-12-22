// How the Workspace's thread folds and joins its parts, as T3 Code's timeline does: a run's fold
// by how the run ended, messages sent one after another, and a long message cut with a fade.
// It keeps pictures of them in apps/desktop/dist/e2e/thread-look.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts thread-look
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { addToFeed, counted, drawn, fieldOf, openFind } from "./find-steps.ts";
import { firstTurnCalls, send, stopNote, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  buttonInView,
  cutFromTop,
  feedTop,
  inHandInView,
  messageFacts,
  pressOnTheWay,
  pressTwice,
  sincePress,
  toStart,
  writeAtOnce,
} from "./thread-look-steps.ts";
import { atEnd, standsStill } from "./thread-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "thread-look",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM);
const SMALLEST = { width: 960, height: 640 } as const;
const TALL = { width: 960, height: 900 } as const;

/** Each run's fold in the feed: its words without the time before them, and whether it is open. */
const folds = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-part=run] > button")].map((fold) => ({
      words: [...fold.childNodes]
        .filter((node) => node instanceof Text)
        .map((node) => node.data)
        .join(""),
      open: fold.getAttribute("aria-expanded") === "true",
    })),
  );

/** Whether the feed's list runs a whole px or more past its view, as `atEnd` measures its end. */
const scrolls = (): boolean => {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement)) return false;
  return Math.floor(list.getBoundingClientRect().height - feed.getBoundingClientRect().height) >= 1;
};

/**
 * Whether the run's steps are folded away and the feed, with a whole px or more still to scroll,
 * stands on its end, read in one frame. A feed with nothing to scroll is at its end however it acts.
 */
const foldedAtEnd = (): boolean => {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  const steps = document.querySelector("[data-part=run] ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement)) return false;
  if (steps !== null && steps.getClientRects().length > 0) return false;
  const end = Math.floor(list.getBoundingClientRect().height - feed.getBoundingClientRect().height);
  return end >= 1 && end === feed.scrollTop;
};

/** `key`'s words with the time left out, to know a fold by. */
const without = (say: ReturnType<typeof messagesOf>, key: string) =>
  say(key, { duration: "" }).trim();

// T3 Code folds a turn's work into one line when the turn ends (MessagesTimeline.logic.ts,
// `deriveTurnFolds`). The turn here ends only once the test makes the file it waits for.
void test(
  "a run stands open while it works and folds when it ends, with the feed still on its end",
  LIMIT,
  async () => {
    const userData = freshFolder("thread-look-fold");
    const cue = join(freshFolder("thread-look-cue"), "turn-ends");
    const turns = [{ calls: CALLS, endsWhen: cue }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await setPageSize(page, SMALLEST);
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      const working = await folds(page);
      assert.equal(working.length, 1);
      assert.equal(working[0]?.open, true);
      assert.ok(working[0]?.words.startsWith(without(say, "feed.working")));
      // The feed is longer than its view here, so its end is a place it could leave.
      assert.ok(await page.evaluate(scrolls));
      await shownWhen(page, atEnd);
      writeFileSync(cue, "");
      const worked = page.locator("[data-part=run] > button");
      await shown(worked.filter({ hasText: without(say, "feed.worked") }), { timeout: STEP_MS });
      const [ended] = await folds(page);
      assert.equal(ended?.open, false);
      assert.ok(ended?.words.startsWith(without(say, "feed.worked")));
      await shownWhen(page, foldedAtEnd);
    } finally {
      await app.close();
    }
  },
);

// T3 Code keeps a turn the person stopped itemized until a newer turn starts, and its fold reads
// "You stopped after" (MessagesTimeline.logic.ts, `interruptedRunIds` and `turnFoldLabel`).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a run the person stopped stays open and says so, and folds when the next run starts`,
    LIMIT,
    async () => {
      const userData = freshFolder(`thread-look-stop-${language}`);
      const turns = [{ calls: CALLS.slice(0, 1), waits: true }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        // By its whole name: the stopped run's fold is a button with "stopped" in its words.
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await stop.click({ timeout: STEP_MS });
        await shown(stopNote(page, say), { timeout: STEP_MS });
        const [stopped] = await folds(page);
        assert.equal(stopped?.open, true);
        assert.ok(stopped?.words.startsWith(without(say, "feed.stoppedAfter")));
        const phrase = without(say, "feed.stoppedAfter").split(" ").slice(0, 2).join(" ");
        const mentions = page.locator("[data-part=feed]").getByText(phrase);
        assert.equal(await mentions.count(), 1, "Only the run heading should say who stopped it");
        await shown(page.getByRole("button", { name: say("run.tryAgain") }));
        await page.screenshot({ path: join(shots, `${language}-stopped.png`) });
        await page.evaluate((id) => window.applycalm.tryJobAgain(id), shownId(page));
        await shown(stop, { timeout: STEP_MS });
        const [before, now] = await folds(page);
        assert.deepEqual(
          {
            open: before?.open,
            stopped: before?.words.startsWith(without(say, "feed.stoppedAfter")),
          },
          { open: false, stopped: true },
        );
        assert.equal(now?.open, true);
        await stop.click();
        await shown(stopNote(page, say).nth(1), { timeout: STEP_MS });
        assert.equal(await mentions.count(), 2, "Each stopped run should say it once");
      } finally {
        await app.close();
      }
    },
  );

// A press on a finished fold is the person's and outlives a newer run, as T3 Code keeps the folds
// a person opened (`unfoldedRunIds`).
void test(
  "a stopped run in a feed read later stands open, and a press folds it and opens it again",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("thread-look-press"), {
      language: "en",
      appearance: "light",
    });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await openScreen(page, "workspace/kestrel/stopped");
      const fold = page.locator("[data-part=run] > button");
      await shown(fold);
      const [stopped] = await folds(page);
      assert.equal(stopped?.open, true);
      // The run of this made-up feed worked for 14 seconds.
      assert.match(stopped?.words ?? "", new RegExp(`^${without(say, "feed.stoppedAfter")} 14\\D`));
      await shown(page.locator("[data-part=step]"));
      await fold.click();
      assert.equal((await folds(page))[0]?.open, false);
      await fold.click();
      await shown(page.locator("[data-part=step]"));
    } finally {
      await app.close();
    }
  },
);

/** Runs `steps` on the made-up feed with a long message and three sent one after another. */
async function onMessages(
  name: string,
  language: "en" | "ar",
  steps: (page: Page, say: ReturnType<typeof messagesOf>) => Promise<void>,
): Promise<void> {
  const app = await startApp(freshFolder(name), { language, appearance: "light" });
  try {
    await setPageSize(app.page, SMALLEST);
    await openScreen(app.page, "workspace/kestrel/messages");
    await shown(app.page.locator("[data-from=person]").first());
    // On a slow machine a message shows before the feed's first move to its end. A scroll to the
    // start before that move changes nothing, and the feed then leaves for its end.
    await shownWhen(app.page, scrolls);
    await shownWhen(app.page, atEnd);
    await steps(app.page, messagesOf(language));
  } finally {
    await app.close();
  }
}

// T3 Code cuts a message at 11rem with a fade once it stands twice that tall, under a button
// that reads "Show full message" and then "Show less" (TimelineUserMessageRow.tsx).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a long message is cut with a fade and its button shows it whole and cuts it again`,
    LIMIT,
    async () => {
      await onMessages(`thread-look-cut-${language}`, language, async (page, say) => {
        const full = page.getByRole("button", { name: say("feed.showFull") });
        const less = page.getByRole("button", { name: say("feed.showLess") });
        // In a window this tall the feed stands on its end with the message's button in view. The
        // window's growth leaves the feed half a pixel past its end until the feed's next frame.
        await setPageSize(page, TALL);
        await shown(full);
        await shownWhen(page, atEnd);
        const reach = await page.evaluate(buttonInView, say("feed.showFull"));
        assert.ok(reach.fromTop >= 0 && reach.fromFoot >= 0, JSON.stringify(reach));
        const long = await page.evaluate(messageFacts, 0);
        assert.deepEqual(
          { shows: long.shows, cut: long.cut, fades: long.fades, open: long.open },
          { shows: 11 * long.rem, cut: true, fades: true, open: "false" },
        );
        assert.ok(long.holds >= 22 * long.rem, JSON.stringify(long));
        // A message that shows whole has no button and no fade.
        const short = await page.evaluate(messageFacts, 1);
        assert.deepEqual(
          { cut: short.cut, fades: short.fades, button: short.button },
          { cut: false, fades: false, button: null },
        );
        await page.screenshot({ path: join(shots, `${language}-long-cut.png`) });
        // The feed follows its end here. The press is the person's, at the place they read, so
        // the feed stays there as the message grows under it, and follows no more.
        const before = await page.evaluate(feedTop);
        await full.click();
        await shown(less);
        await shown(page.getByRole("button", { name: say("feed.toEnd") }));
        assert.equal(await page.evaluate(feedTop), before);
        const whole = await page.evaluate(messageFacts, 0);
        assert.deepEqual(
          { shows: whole.shows, cut: whole.cut, fades: whole.fades, open: whole.open },
          { shows: whole.holds, cut: false, fades: false, open: "true" },
        );
        await page.screenshot({ path: join(shots, `${language}-long-whole.png`) });
        // In the smallest window the entries under the message are taller than the feed's view,
        // so the cut would leave the pressed button over the view. It is brought back into it,
        // 16 px clear of the view's top.
        await setPageSize(page, SMALLEST);
        await less.scrollIntoViewIfNeeded();
        await less.click();
        await shown(full);
        assert.equal((await page.evaluate(messageFacts, 0)).shows, 11 * long.rem);
        const place = await page.evaluate(buttonInView, say("feed.showFull"));
        // A scroll lands on a whole device pixel, so the 16 px are met within one.
        assert.ok(place.fromTop >= 15 && place.fromFoot >= 0, JSON.stringify(place));
      });
    },
  );

// T3 Code flattens the corners between messages sent one after another (`groupedWithPrevious`
// and `groupedWithNext`). The corners are the end side's, which is the left one in Arabic.
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, messages sent one after another flatten the end corners between them`,
    LIMIT,
    async () => {
      await onMessages(`thread-look-join-${language}`, language, async (page) => {
        const [alone, first, middle, last] = await Promise.all(
          [0, 1, 2, 3].map((index) => page.evaluate(messageFacts, index)),
        );
        assert.deepEqual(alone?.end, [10, 10]);
        assert.deepEqual(first?.end, [10, 4]);
        assert.deepEqual(middle?.end, [4, 4]);
        assert.deepEqual(last?.end, [4, 10]);
        for (const one of [alone, first, middle, last]) assert.deepEqual(one?.start, [10, 10]);
        await page.locator("[data-from=person]").nth(3).scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${language}-joined.png`) });
      });
    },
  );

// T3 Code's find counts words in a message's cut part and opens the message to go to them
// (threadFindHighlights.ts, `revealFolded`).
void test(
  "find counts words in a long message's cut part, and a step to them opens the message with the match in view",
  LIMIT,
  async () => {
    await onMessages("thread-look-find", "en", async (page, say) => {
      await page.evaluate(toStart);
      await openFind(page, say);
      await fieldOf(page, say).fill("night shifts");
      // The first match is in the cut part of the message in view, so the message opens for it.
      await counted(page, 2, 1);
      await shown(page.getByRole("button", { name: say("feed.showLess") }));
      await shownWhen(page, inHandInView);
      await page.keyboard.press("Enter");
      await counted(page, 2, 2);
      await page.keyboard.press("Shift+Enter");
      await counted(page, 2, 1);
      await shownWhen(page, inHandInView);
      await page.screenshot({ path: join(shots, "en-find-in-long.png") });
    });
  },
);

void test(
  "find opened with the feed's view under a cut message starts from the match in view and leaves the message cut",
  LIMIT,
  async () => {
    await onMessages("thread-look-find-under", "en", async (page, say) => {
      // More of the feed under the message, so that its cut is over the top of the view.
      await addToFeed(page, `<p style="height: 600px">A made-up line from the agent.</p>`);
      await drawn(page);
      assert.ok(await page.evaluate(atEnd));
      assert.ok((await page.evaluate(cutFromTop)) < 0);
      await openFind(page, say);
      await fieldOf(page, say).fill("night shifts");
      await counted(page, 2, 2);
      assert.equal(await page.getByRole("button", { name: say("feed.showFull") }).count(), 1);
      // A step back goes to the words in the cut part, and opens the message for them.
      await page.keyboard.press("Shift+Enter");
      await counted(page, 2, 1);
      await shown(page.getByRole("button", { name: say("feed.showLess") }));
      await shownWhen(page, inHandInView);
    });
  },
);

// The council found three orders of events that lost the person's place (2026-12-09). The move
// to the end went on after a press on a message's button, and took the message out of view.
void test(
  "a press on a message's button during the move to the end stops the move where they pressed",
  LIMIT,
  async () => {
    await onMessages("thread-look-press-on-way", "en", async (page, say) => {
      await page.evaluate(toStart);
      await shown(page.getByRole("button", { name: say("feed.toEnd") }));
      await page.evaluate(pressOnTheWay, {
        toEnd: say("feed.toEnd"),
        words: say("feed.showFull"),
      });
      await shown(page.getByRole("button", { name: say("feed.showLess") }));
      await shownWhen(page, standsStill);
      const went = await page.evaluate(sincePress);
      assert.ok(Math.abs(went) < 1, `the feed went ${went} px on after the press`);
    });
  },
);

// The first press's wait of two frames ended the second press's hold, and a feed that followed
// its end went there with the message that had just grown.
void test(
  "a second press a frame after the first keeps the feed's place as the first did",
  LIMIT,
  async () => {
    await onMessages("thread-look-press-twice", "en", async (page, say) => {
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      await setPageSize(page, TALL);
      await page.getByRole("button", { name: say("feed.showFull") }).click();
      await shown(toEnd);
      // Whole, the message leaves the feed's end out of reach. The feed follows it again.
      await toEnd.click();
      await shownWhen(page, atEnd);
      await page.evaluate(pressTwice, {
        first: say("feed.showLess"),
        second: say("feed.showFull"),
      });
      await shown(page.getByRole("button", { name: say("feed.showLess") }));
      await drawn(page);
      const went = await page.evaluate(sincePress);
      assert.ok(Math.abs(went) < 1, `the feed went ${went} px on after the second press`);
    });
  },
);

// A phrase that asked a cut message to open left that owed when the next phrase matched nothing,
// and words that came later were gone to, though find holds the feed where the person reads.
void test(
  "a phrase changed before a cut message opened owes no move, and words that come later move nothing",
  LIMIT,
  async () => {
    await onMessages("thread-look-find-owed", "en", async (page, say) => {
      await page.evaluate(toStart);
      await openFind(page, say);
      await fieldOf(page, say).evaluate(writeAtOnce, ["night shifts", "zebra crossing"]);
      await counted(page, 0);
      await shown(page.getByRole("button", { name: say("feed.showLess") }));
      const before = await page.evaluate(feedTop);
      await addToFeed(page, "<p>A made-up line about a zebra crossing.</p>");
      await counted(page, 1, 1);
      await drawn(page);
      assert.equal(await page.evaluate(feedTop), before);
    });
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
