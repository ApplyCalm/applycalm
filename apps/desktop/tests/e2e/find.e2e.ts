// Find in the Workspace's feed, built as T3 Code's find in thread is (docs/t3/timeline.md §17): a
// bar over the feed's top, every match marked and one in hand, and steps around both ends.
// Reviewed on made-up data, in English and Arabic, light and dark. It keeps a picture of each in
// apps/desktop/dist/e2e/find for the owner.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "find");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up words of Tallbird's feed (AGENTS.md, rule 8), which more than one of its entries hold.
const PHRASE = { en: "booking", ar: "السيرة" } as const;

const fieldOf = (page: Page, say: Say) => page.getByRole("searchbox", { name: say("find.label") });
const boxOf = (page: Page, say: Say) => page.getByRole("textbox", { name: say("composer.label") });

/** Opens the find bar with the shortcut, as a person does. */
async function openFind(page: Page, say: Say): Promise<void> {
  await page.keyboard.press("ControlOrMeta+f");
  await shown(fieldOf(page, say));
}

/** What the page shows of find: its count, its marks and where the feed stands. */
const findFacts = (page: Page) =>
  page.evaluate(() => {
    const feed = document.querySelector("[data-part=feed]");
    const count = document.querySelector("[data-part=find-count]");
    if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
    const inHand = [...(CSS.highlights.get("applycalm-find-in-hand") ?? [])];
    const view = feed.getBoundingClientRect();
    return {
      count: count?.textContent ?? null,
      none: count?.classList.contains("text-danger") ?? false,
      others: CSS.highlights.get("applycalm-find")?.size ?? 0,
      inHand: inHand.map((range) => (range instanceof Range ? range.toString() : "")),
      // The match in hand lies in the feed's view, clear of its edges.
      inView: inHand.every((range) => {
        if (!(range instanceof Range)) return false;
        const rect = range.getBoundingClientRect();
        return rect.top >= view.top && rect.bottom <= view.bottom;
      }),
      top: feed.scrollTop,
      focus: document.activeElement?.id ?? "",
    };
  });

/** Waits until the count reads `at` of `of`, and `of` alone when `at` is not given. */
const counted = (page: Page, of: number | "some", at?: number) =>
  shownWhen(
    page,
    ({ wantOf, wantAt, ANY }) => {
      const text = document.querySelector("[data-part=find-count]")?.textContent ?? "";
      const [nowAt, nowOf] = text.split("/").map(Number);
      if (nowAt === undefined || nowOf === undefined || Number.isNaN(nowOf)) return false;
      if (wantOf === "some" ? nowOf < 2 : nowOf !== wantOf) return false;
      return wantAt === ANY || nowAt === wantAt;
    },
    { wantOf: of, wantAt: at ?? -1, ANY: -1 },
  );

const countOf = async (page: Page): Promise<{ at: number; of: number }> => {
  const [at = 0, of = 0] = ((await findFacts(page)).count ?? "").split("/").map(Number);
  return { at, of };
};

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
  ["en", "dark"],
  ["ar", "light"],
] as const) {
  void test(
    `in ${language}, ${appearance}, the shortcut opens find over the feed, and a phrase is counted and marked`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`find-${language}-${appearance}`), {
        language,
        appearance,
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await openScreen(page, "workspace/tallbird");
        await openFind(page, say);
        assert.equal(
          await fieldOf(page, say).evaluate((field) => field === document.activeElement),
          true,
        );
        await fieldOf(page, say).fill(PHRASE[language]);
        await counted(page, "some");
        const facts = await findFacts(page);
        const { of } = await countOf(page);
        // Every match is marked: one in hand, in view, and the others in the second mark.
        assert.deepEqual(
          { inHand: facts.inHand.map((text) => text.toLowerCase()), others: facts.others },
          { inHand: [PHRASE[language]], others: of - 1 },
        );
        assert.equal(facts.inView, true);
        assert.equal(facts.none, false);
        await shown(page.getByRole("button", { name: say("find.next") }));
        // A phrase written against the page's direction still keeps clear of the count and the
        // buttons: the field keeps the page's direction and the room at its end.
        const room = await fieldOf(page, say).evaluate((field) => {
          const style = getComputedStyle(field);
          const beside = field.nextElementSibling?.getBoundingClientRect().width ?? Infinity;
          return {
            asPage: style.direction === getComputedStyle(document.documentElement).direction,
            words: style.unicodeBidi,
            clear: Number.parseFloat(style.paddingInlineEnd) >= beside,
          };
        });
        assert.deepEqual(room, { asPage: true, words: "plaintext", clear: true });
        await page.screenshot({ path: join(shots, `find-${language}-${appearance}.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

void test("Enter and the buttons step through the matches, around both ends", LIMIT, async () => {
  const app = await startApp(freshFolder("find-steps"), { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await openScreen(page, "workspace/tallbird");
    // Read back to the feed's top, so the first match of all is the first in view.
    await page.locator("[data-part=feed]").evaluate((feed) => {
      feed.scrollTop = 0;
    });
    await openFind(page, say);
    await fieldOf(page, say).fill(PHRASE.en);
    await counted(page, "some", 1);
    const { of } = await countOf(page);
    // Shift+Enter from the first match goes around to the last, and Enter back to the first.
    await page.keyboard.press("Shift+Enter");
    await counted(page, of, of);
    assert.equal((await findFacts(page)).inView, true);
    await page.keyboard.press("Enter");
    await counted(page, of, 1);
    await page.getByRole("button", { name: say("find.next") }).click();
    await counted(page, of, 2);
    await page.getByRole("button", { name: say("find.previous") }).click();
    await counted(page, of, 1);
    await page.getByRole("button", { name: say("find.previous") }).click();
    await counted(page, of, of);
    assert.equal((await findFacts(page)).inView, true);
  } finally {
    await app.close();
  }
});

void test(
  "find starts from what is in view, and the shortcut pressed again selects the phrase",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("find-view"), { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      // The feed opens on its newest entry, the CV, and the phrase is first in the fit card above.
      await openFind(page, say);
      await fieldOf(page, say).fill(PHRASE.en);
      await counted(page, "some");
      const { at } = await countOf(page);
      assert.ok(at > 1, `find started at match ${at}, the first of the whole feed`);
      assert.equal((await findFacts(page)).inView, true);
      // The focus leaves the field, and the shortcut brings it back with the phrase selected.
      await boxOf(page, say).focus();
      await page.keyboard.press("ControlOrMeta+f");
      await shownWhen(page, () => {
        const field = document.activeElement;
        return (
          field instanceof HTMLInputElement &&
          field.selectionStart === 0 &&
          field.selectionEnd === field.value.length &&
          field.value !== ""
        );
      });
    } finally {
      await app.close();
    }
  },
);

/** Adds a made-up entry to the feed's list, at its end or its start, as a turn adds one. */
async function addEntry(page: Page, where: "end" | "start"): Promise<void> {
  await page.locator("[data-part=feed] > ol").evaluate((list, place) => {
    const entry = document.createElement("li");
    entry.setAttribute("data-find-text", "");
    const line = document.createElement("p");
    const strong = document.createElement("b");
    strong.textContent = "map";
    line.append("Lead with the ", strong, " work.");
    // A turn's entry is taller than the distance within which the feed counts as at its end.
    const more = ["Then the audits.", "Then the dashboard."].map((words) => {
      const next = document.createElement("p");
      next.textContent = words;
      return next;
    });
    entry.append(line, ...more);
    if (place === "end") list.append(entry);
    else list.prepend(entry);
  }, where);
}

void test(
  "a phrase is found across inline elements, and new words are counted while the feed stays put",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("find-new"), { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      await openFind(page, say);
      await fieldOf(page, say).fill("map work");
      await counted(page, 0);
      const before = await findFacts(page);
      assert.deepEqual(
        { count: before.count, none: before.none, inHand: before.inHand },
        { count: "0/0", none: true, inHand: [] },
      );
      // The feed followed its end. With find open a new entry does not pull it there.
      await addEntry(page, "end");
      await counted(page, 1, 1);
      const after = await findFacts(page);
      assert.deepEqual(
        { inHand: after.inHand, top: after.top },
        { inHand: ["map work"], top: before.top },
      );
      // Find has the feed's place, so "Scroll to end" stays away while its bar is open.
      const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
      assert.equal(await toEnd.count(), 0);
      // An entry above with the same words makes the match in hand the second of two.
      await addEntry(page, "start");
      await counted(page, 2, 2);
      assert.equal(await toEnd.count(), 0);
      // The feed was left short of its end, which shows once the bar is closed.
      await page.keyboard.press("Escape");
      await shown(toEnd);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a folded run's steps and words only a screen reader gets are not searched",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("find-left-out"), {
      language: "en",
      appearance: "light",
    });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await openScreen(page, "workspace/kestrel/stopped");
      await openFind(page, say);
      // The person's message is read aloud as theirs. Those words are no part of what shows.
      await fieldOf(page, say).fill(say("feed.yourMessage"));
      await counted(page, 0);
      await fieldOf(page, say).fill(say("feed.openedJob"));
      await counted(page, 0);
      // What the person wrote is searched.
      await fieldOf(page, say).fill("kestrelmaps.com");
      await counted(page, 1, 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Escape and Close find close the bar, clear the marks and give the message box the focus",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("find-close"), { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await openScreen(page, "workspace/tallbird");
      for (const close of ["Escape", "button"] as const) {
        await openFind(page, say);
        await fieldOf(page, say).fill(PHRASE.en);
        await counted(page, "some");
        if (close === "Escape") await page.keyboard.press("Escape");
        else await page.getByRole("button", { name: say("find.close") }).click();
        await shownWhen(page, () => document.querySelector("[data-part=find]") === null);
        const facts = await findFacts(page);
        assert.deepEqual(
          { inHand: facts.inHand, others: facts.others, focus: facts.focus },
          { inHand: [], others: 0, focus: "composer" },
        );
      }
    } finally {
      await app.close();
    }
  },
);

void test("another application's feed opens with no find bar", LIMIT, async () => {
  const app = await startApp(freshFolder("find-other"), { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await openScreen(page, "workspace/tallbird");
    await openFind(page, say);
    await fieldOf(page, say).fill(PHRASE.en);
    await counted(page, "some");
    // The sidebar's Working on leads to another application, on the same page.
    await page.locator("nav a[href*='workspace/']:not([aria-current])").first().click();
    await shownWhen(page, () => document.querySelector("[data-part=find]") === null);
    await shown(page.locator("[data-part=feed]"));
    const facts = await findFacts(page);
    assert.deepEqual({ inHand: facts.inHand, others: facts.others }, { inHand: [], others: 0 });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
