// The smaller parts of the Workspace's thread that follow T3 Code's: the header's title on one
// line, a smooth move to the feed's end, a step that opens, and the line for a change of agent.
// It keeps pictures of them in apps/desktop/dist/e2e/thread-parts.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts thread-parts
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { LONG_MODEL_ID } from "../../src/renderer/preview/data/kestrel-fill.ts";
import { fieldOf } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  atEnd,
  copiedLine,
  detailFacts,
  dotsOffFirstLine,
  growNewest,
  lineFacts,
  pressToEnd,
  readBack,
  selected,
  fromEnd,
  scrollOnTheWay,
  sinceWheel,
  wheelNearEnd,
  standsStill,
  titleFacts,
  toFeedTop,
  wrapGaps,
  wheelAsItGrows,
} from "./thread-steps.ts";

const neverInFront = watchFront();
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "thread-parts",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

type Language = "en" | "ar";
type Page = Awaited<ReturnType<typeof startApp>>["page"];
const SMALLEST = { width: 960, height: 640 } as const;

/** Runs `steps` in a light app in `language`. */
async function inApp(
  name: string,
  language: Language,
  steps: (page: Page) => Promise<void>,
): Promise<void> {
  const app = await startApp(freshFolder(name), { language, appearance: "light" });
  try {
    await steps(app.page);
  } finally {
    await app.close();
  }
}

// T3 Code's header keeps the thread's title on one line, cut with an ellipsis, tells it whole in
// a tooltip, and reads it in the direction of its own words (ChatHeader.tsx).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the header's title keeps to one line, tells a cut role whole and starts where its own words start`,
    LIMIT,
    async () => {
      await inApp(`thread-title-${language}`, language, async (page) => {
        await setPageSize(page, SMALLEST);
        await openScreen(page, "workspace/brightwater");
        await shown(page.locator("[data-part=agent] header h1"));
        const long = await page.evaluate(titleFacts);
        assert.deepEqual(
          { lines: long.lines, cut: long.cut, told: long.told, direction: long.direction },
          { lines: 1, cut: true, told: "Frontend Engineer, Customer Portal", direction: "ltr" },
        );
        await page.screenshot({ path: join(shots, `${language}-title-cut.png`) });
        // An Arabic role reads from the right in either app, and starts on the header's line.
        await openScreen(page, "workspace/waha");
        await shown(page.locator("[data-part=agent] header h1"));
        const arabic = await page.evaluate(titleFacts);
        assert.deepEqual(
          { lines: arabic.lines, cut: arabic.cut, direction: arabic.direction },
          { lines: 1, cut: false, direction: "rtl" },
        );
        assert.equal(arabic.told, arabic.words);
        assert.equal(arabic.fromLine, 0);
        assert.equal(long.fromLine, 0);
        await page.screenshot({ path: join(shots, `${language}-title-arabic.png`) });
      });
    },
  );

// T3 Code's "Scroll to end" goes there with a smooth move, and at once under reduced motion
// (useTimelineFollow.ts, `scrollToEnd(true)`).
void test(
  "Scroll to end moves the feed smoothly and follows what comes on the way, and goes at once under reduced motion",
  LIMIT,
  async () => {
    await inApp("thread-to-end", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      // One frame after the press the feed is on its way, and the button has left.
      const onTheWay = await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
      assert.ok(onTheWay > 0, `${onTheWay} px from the end after one frame`);
      await shownWhen(page, atEnd);
      assert.equal(await toEnd.count(), 0);
      // An entry that grows while the feed is on its way is followed to its new end.
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: true });
      await shownWhen(page, atEnd);
      assert.equal(await toEnd.count(), 0);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      assert.equal(await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false }), 0);
    });
  },
);

// A person who scrolls while the feed is on its way to the end has their place, as with any
// scroll back from the end.
void test("a scroll back during the move to the end keeps the person's place", LIMIT, async () => {
  await inApp("thread-to-end-back", "en", async (page) => {
    const say = messagesOf("en");
    await setPageSize(page, SMALLEST);
    await openScreen(page, "workspace/tallbird");
    const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
    await page.evaluate(readBack, 300);
    await shown(toEnd);
    await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
    await page.evaluate(readBack, 200);
    await shown(toEnd);
    assert.equal(await page.evaluate(atEnd), false);
  });
});

// Chromium ended the wheel's scroll and went on with the move, so "Scroll to end" showed over a
// feed that was still on its way. The wheel now stops the move, as it does a scroll by hand.
void test(
  "a wheel turned during the move to the end stops it there, also while an entry grows",
  LIMIT,
  async () => {
    await inApp("thread-to-end-wheel", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      const feed = await page.locator("[data-part=feed]").boundingBox();
      assert.ok(feed !== null);
      await page.mouse.move(feed.x + feed.width / 2, feed.y + feed.height / 2);
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
      await page.mouse.wheel(0, -400);
      await page.evaluate(growNewest);
      await shown(toEnd);
      assert.equal(await page.evaluate(standsStill), true);
      assert.equal(await page.evaluate(atEnd), false);
    });
  },
);

// The council found two ways the wheel lost the person's place (2026-12-09). An entry that grew
// before the wheel's scroll ended took the feed to its end. The move now stops as the wheel turns.
void test(
  "an entry that grows as the wheel turns during the move to the end is not followed",
  LIMIT,
  async () => {
    await inApp("thread-wheel-grows", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      const short = await page.evaluate(wheelAsItGrows, say("feed.toEnd"));
      assert.ok(short >= 200, `the feed is ${short} px from its end`);
      await shown(toEnd);
      assert.equal(await page.evaluate(standsStill), true);
    });
  },
);

// A wheel that ended within the 40 px where the feed follows took it on to its end.
void test(
  "a wheel turned near the end of the move takes the feed no nearer to it",
  LIMIT,
  async () => {
    await inApp("thread-wheel-near", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      await page.evaluate(readBack, 300);
      await shown(page.getByRole("button", { name: say("feed.toEnd") }));
      await page.evaluate(wheelNearEnd, say("feed.toEnd"));
      await shownWhen(page, standsStill);
      const went = await page.evaluate(sinceWheel);
      assert.ok(Math.abs(went) < 1, `the feed went ${went} px on after the wheel turned`);
    });
  },
);

// A key or the bar scrolls with no wheel, and its scroll's end is what stops the move. One that
// ended within the 40 px took the feed on to its end.
void test(
  "a scroll that ends near the end during the move leaves the feed there",
  LIMIT,
  async () => {
    await inApp("thread-scroll-near", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      await page.evaluate(readBack, 300);
      await shown(page.getByRole("button", { name: say("feed.toEnd") }));
      await page.evaluate(scrollOnTheWay, { toEnd: say("feed.toEnd"), back: 30 });
      await shownWhen(page, standsStill);
      assert.equal(await page.evaluate(fromEnd), 30);
    });
  },
);

// The feed remembered the px of its old end. A scroll that ended on that px, in a feed grown
// 200 px since, was taken for the feed's own, and "Scroll to end" stayed away.
void test(
  "a scroll that ends on the feed's old end during the move is the person's",
  LIMIT,
  async () => {
    await inApp("thread-scroll-old-end", "en", async (page) => {
      const say = messagesOf("en");
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      await page.evaluate(readBack, 300);
      await shown(toEnd);
      await page.evaluate(growNewest);
      await page.evaluate(scrollOnTheWay, { toEnd: say("feed.toEnd"), back: 200 });
      await shown(toEnd);
      await shownWhen(page, standsStill);
      assert.equal(await page.evaluate(fromEnd), 200);
    });
  },
);

// Find holds the feed still, and a move to the end that it met went on under it.
void test("find opened during the move to the end stops the feed where it is", LIMIT, async () => {
  await inApp("thread-to-end-find", "en", async (page) => {
    const say = messagesOf("en");
    await setPageSize(page, SMALLEST);
    await openScreen(page, "workspace/tallbird");
    await page.evaluate(readBack, 300);
    await shown(page.getByRole("button", { name: say("feed.toEnd") }));
    await page.evaluate(pressToEnd, { toEnd: say("feed.toEnd"), grow: false });
    await page.keyboard.press("ControlOrMeta+f");
    await shown(fieldOf(page, say));
    assert.equal(await page.evaluate(standsStill), true);
  });
});

/** Fernbrook's run that filled the form, the fourth of its five, whose steps the tests read. */
const filling = (page: Page) => page.locator("[data-part=run]").nth(3);

async function openFilling(page: Page): Promise<void> {
  await openScreen(page, "workspace/fernbrook");
  await filling(page).getByRole("button").first().click();
  await shown(filling(page).locator("[data-part=step]").first());
}

// T3 Code's work row opens with a press, Enter or Space, its chevron turns and its label wraps
// in full. A row with no more to show than its line is no button (TimelineWorkEntryRow.tsx).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a step whose detail is cut opens to show it whole, by a press and by the keys`,
    LIMIT,
    async () => {
      await inApp(`thread-step-${language}`, language, async (page) => {
        const say = messagesOf(language);
        await openFilling(page);
        const steps = filling(page).locator("[data-part=step]");
        const saved = steps.filter({ hasText: say("feed.usedSaved") });
        const opens = saved.getByRole("button");
        await shown(opens);
        assert.equal(await opens.getAttribute("aria-expanded"), "false");
        const words = say("feed.usedSaved");
        assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: true });
        // A step with nothing after its words opens nothing.
        const plain = steps.filter({ hasText: say("feed.filledContact") });
        assert.equal(await plain.getByRole("button").count(), 0);
        await opens.click();
        await shown(saved.locator("[aria-expanded=true]"));
        const open = await page.evaluate(detailFacts, words);
        assert.ok(open.lines > 1, `${open.lines} lines`);
        assert.equal(open.cut, false);
        await page.screenshot({ path: join(shots, `${language}-step-open.png`) });
        // The open words are there to select, so they show the text cursor and the step the hand.
        const cursors = await Promise.all(
          [saved.locator("bdi"), opens].map((one) =>
            one.evaluate((element) => getComputedStyle(element).cursor),
          ),
        );
        assert.deepEqual(cursors, ["text", "pointer"]);
        // A press on the open detail is the person's, to select its words, as on T3 Code's
        // opened output. The council found a double press closed the step (2026-12-09).
        await saved.locator("bdi").click();
        assert.equal(await opens.getAttribute("aria-expanded"), "true");
        await saved.locator("bdi").dblclick();
        assert.equal(await opens.getAttribute("aria-expanded"), "true");
        assert.notEqual(await page.evaluate(selected), "");
        // A press on the step's own words closes it, and one more opens it.
        await saved.getByText(words).click();
        await shown(saved.locator("[aria-expanded=false]"));
        await saved.getByText(words).click();
        await shown(saved.locator("[aria-expanded=true]"));
        await opens.focus();
        await page.keyboard.press("Enter");
        await shown(saved.locator("[aria-expanded=false]"));
        assert.deepEqual(await page.evaluate(detailFacts, words), { lines: 1, cut: true });
        await page.keyboard.press("Space");
        await shown(saved.locator("[aria-expanded=true]"));
        // An open step is still open when its run is folded and opened again, as T3 Code's is.
        const fold = filling(page).getByRole("button").first();
        await fold.click();
        await shown(saved, { state: "detached" });
        await fold.click();
        await shown(saved.locator("[aria-expanded=true]"));
      });
    },
  );

async function checkAgentColumns(page: Page) {
  const { lines: drawn, step } = await page.evaluate(lineFacts);
  const [first, second] = drawn;
  assert.ok(first !== undefined && second !== undefined);
  assert.equal(first.switchAt, step.slot);
  assert.equal(second.switchAt, null);
  for (const facts of [first, second]) {
    assert.equal(facts.slot, step.slot);
    // Its time and its words start where a step's do, and no rule runs beside it.
    const off = { time: facts.time - step.time, words: facts.words - step.words };
    assert.ok(Math.abs(off.time) <= 1 && Math.abs(off.words) <= 1, JSON.stringify(off));
    assert.equal(facts.rules, 0);
  }
  // What the line is, "Agent changed", is drawn on the first and only read out on the second.
  assert.ok(first.label > 16, JSON.stringify(first));
  assert.ok(second.label <= 1, JSON.stringify(second));
}

// T3 Code draws a handoff as a row of the timeline's work since 2026-12-13, with no rule
// (TimelineSystemDivider.tsx, WorkLog.tsx), and a switch inside one harness as what changed and
// no more (V2LifecycleRow.tsx, `HandoffRow` and `ModelSwitchRow`; Questions 69 and 89).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a change of agent is a row of the feed's work, and a change inside one account names what changed alone`,
    LIMIT,
    async () => {
      await inApp(`thread-agent-${language}`, language, async (page) => {
        const say = messagesOf(language);
        await openScreen(page, "workspace/kestrel/reasoning");
        const lines = page.locator("[data-part=agent-changed]");
        await shown(lines.nth(1));
        const account = lines.nth(0);
        await shown(account.getByText(say("feed.agentChanged")));
        await shown(account.getByText("Work"));
        await shown(account.getByText("gpt-6.2-astra"));
        const inside = lines.nth(1);
        const high = say("settings.providers.effort.high");
        const fast = say("settings.providers.speed.fast");
        const low = say("settings.providers.effort.low");
        const standard = say("settings.providers.speed.standard");
        const to = say("feed.agentChangedTo");
        assert.equal(
          await inside.locator("p").textContent(),
          `${say("feed.agentChanged")}${high}${fast}${to}${low}${standard}`,
        );
        // A copy of the line takes its time and the words the person sees, and not the two only
        // read out.
        const time = await inside.evaluate((row) =>
          row.querySelector("time")?.textContent?.replaceAll(/\s/gu, ""),
        );
        assert.ok(time !== undefined && time.length > 0);
        assert.equal(await page.evaluate(copiedLine, 1), `${time}${high}${fast}${low}${standard}`);
        await shown(account.getByText(to));
        // The run before the first line is folded, as it is done: open it, so its steps show by the
        // lines (councils of agent-row).
        const run = account.locator("xpath=preceding::*[@data-part='run'][1]");
        await run.getByRole("button").first().click();
        await shown(run.locator("[data-part=step]").first());
        await checkAgentColumns(page);
        // The picture shows the open run's steps over both lines, to read their columns.
        await run.locator("[data-part=step]").first().evaluate(toFeedTop);
        await page.screenshot({ path: join(shots, `${language}-agent-lines.png`) });
        // At the smallest window the parts after a name wrap, so no name is cut to a letter.
        await setPageSize(page, SMALLEST);
        await shown(account);
        const cut = await account
          .locator("bdi")
          .evaluateAll((cells) =>
            cells
              .filter((cell) => cell.scrollWidth > cell.clientWidth)
              .map((cell) => cell.textContent),
          );
        assert.deepEqual(cut, []);
        // The arrow keeps to the first line of the agent after it, as the row's icon does.
        const arrow = await account.locator("svg.lucide-arrow-right").boundingBox();
        const name = await account.locator("bdi", { hasText: "Work" }).boundingBox();
        assert.ok(arrow !== null && name !== null);
        const off = arrow.y + arrow.height / 2 - (name.y + name.height / 2);
        assert.ok(Math.abs(off) <= 2, String(off));
        assert.equal(language === "ar" ? arrow.x > name.x : arrow.x < name.x, true);
      });
    },
  );

// A model's id has no space to wrap at, so a long one breaks anywhere and the feed keeps its
// width, as T3 Code's wrapped work row does (WorkLog.tsx, `wrap-anywhere`; council of agent-row).
for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a long model id on a change of agent breaks, and the feed keeps its width`,
    LIMIT,
    async () => {
      await inApp(`thread-agent-long-${language}`, language, async (page) => {
        await openScreen(page, "workspace/kestrel/longModel");
        await setPageSize(page, SMALLEST);
        const lines = page.locator("[data-part=agent-changed]");
        await shown(lines.nth(1));
        for (const line of [lines.nth(0), lines.nth(1)]) await shown(line.getByText(LONG_MODEL_ID));
        const feed = page.locator("[data-part=feed]");
        const wide = await feed.evaluate((element) => [element.scrollWidth, element.clientWidth]);
        assert.ok(
          wide[0] !== undefined && wide[1] !== undefined && wide[0] <= wide[1],
          String(wide),
        );
        // A dot stands on the first line of the part after it, as the row's icon does.
        const off = await page.evaluate(dotsOffFirstLine);
        assert.ok(off.length > 0 && off.every((one) => Math.abs(one) <= 1), String(off));
        // A side that wraps keeps its lines as near as the row's own, so no line looks the other
        // side's (council of agent-row).
        assert.deepEqual(await page.evaluate(wrapGaps), ["4px"]);
        await lines.nth(0).evaluate(toFeedTop);
        await page.screenshot({ path: join(shots, `${language}-agent-long.png`) });
      });
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
