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
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import {
  addToFeed,
  boxOf,
  counted,
  countOf,
  drawn,
  fieldOf,
  findFacts,
  openFind,
  roomOf,
} from "./find-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "find");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up words of Tallbird's feed (AGENTS.md, rule 8), which more than one of its entries hold.
const PHRASE = { en: "booking", ar: "السيرة" } as const;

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
        assert.deepEqual(
          { inView: facts.inView, none: facts.none, marked: facts.marked },
          { inView: true, none: false, marked: true },
        );
        await shown(page.getByRole("button", { name: say("find.next") }));
        assert.deepEqual(await roomOf(page, say), {
          asPage: true,
          words: "plaintext",
          clear: true,
        });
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
    // One letter in a long feed gives the widest count, which still leaves the phrase its room.
    await page.locator("[data-part=feed]").evaluate((feed) => {
      const entry = document.createElement("li");
      entry.setAttribute("data-find-text", "");
      entry.textContent = "e ".repeat(2000);
      feed.querySelector("ol")?.append(entry);
      feed.scrollTop = feed.scrollHeight;
    });
    await fieldOf(page, say).fill("e");
    await counted(page, "some");
    const wide = await countOf(page);
    assert.ok(
      wide.at >= 1000 && wide.of >= 2000,
      `a count of four digits each, not ${wide.at}/${wide.of}`,
    );
    assert.equal((await roomOf(page, say)).clear, true);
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

void test("a run's steps and words only a screen reader gets are not searched", LIMIT, async () => {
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
    // The run the person stopped stands open, so its steps are in the page, and find still
    // leaves them out.
    await shown(page.getByText(say("feed.openedJob")).first());
    await fieldOf(page, say).fill(say("feed.openedJob"));
    await counted(page, 0);
    assert.equal((await findFacts(page)).none, true);
    // What the person wrote is searched.
    await fieldOf(page, say).fill("kestrelmaps.com");
    await counted(page, 1, 1);
  } finally {
    await app.close();
  }
});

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
          { inHand: facts.inHand, others: facts.others, focus: facts.focus, marked: facts.marked },
          { inHand: [], others: 0, focus: "composer", marked: false },
        );
      }
    } finally {
      await app.close();
    }
  },
);

void test("the shortcut opens no bar while a menu has the keys", LIMIT, async () => {
  const app = await startApp(freshFolder("find-menu"), { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await openScreen(page, "workspace/tallbird");
    await page.locator("[data-part=agent] [data-part=status]").click();
    const choice = page.getByRole("option").first();
    await shown(choice);
    await page.keyboard.press("ControlOrMeta+f");
    assert.equal(await fieldOf(page, say).count(), 0);
    assert.equal(await choice.isVisible(), true);
    // With the menu closed, the same press opens the bar.
    await page.keyboard.press("Escape");
    await shownWhen(page, () => document.querySelector("[data-part=picker]") === null);
    await openFind(page, say);
  } finally {
    await app.close();
  }
});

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

/** If nothing matches on screen, Find reveals the first result from the current position. */
async function findOffscreen(page: Page, field: Locator, address: Locator): Promise<void> {
  await field.clear();
  await addToFeed(page, `<p>${"Kestrel Maps ".repeat(100)}</p>`, "start");
  await drawn(page);
  await address.evaluate((box) => {
    const feed = box.closest("[data-part=feed]");
    if (!feed) throw new Error("No feed around the address");
    box.scrollTop = 0;
    feed.scrollTop += box.getBoundingClientRect().bottom - feed.getBoundingClientRect().bottom + 24;
  });
  await drawn(page);
  const later = await page.locator("#current").evaluate((line) => {
    const feed = line.closest("[data-part=feed]");
    return feed && line.getBoundingClientRect().top >= feed.getBoundingClientRect().bottom;
  });
  assert.ok(later);
  await field.fill("team=marsh");
  await counted(page, 2);
  assert.equal((await findFacts(page)).count, "1/2");
  assert.ok((await findFacts(page)).inView);
  assert.ok(await address.evaluate((box) => box.scrollTop > 0));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, Find passes an address match hidden by its box and one behind the bar`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`find-covered-${language}`), {
        language,
        appearance: language === "en" ? "light" : "dark",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await openScreen(page, "workspace/kestrel");
        const address = page.getByRole("region", { name: say("site.address") });
        await shown(address);
        await openFind(page, say);
        await addToFeed(page, '<p id="current">team=marsh</p>');
        await addToFeed(page, `<p>${"Kestrel Maps ".repeat(100)}</p>`);
        const covered = await address.evaluate((box) => {
          const feed = box.closest("[data-part=feed]");
          const bar = document.querySelector("[data-part=find]")?.getBoundingClientRect();
          if (!feed || !bar) throw new Error("No Find bar over the feed");
          const text = document.createTextNode(
            `https://apply.workable.com/marsh?id=${"7".repeat(1500)}&team=marsh`,
          );
          box.replaceChildren(text);
          box.scrollTop = box.scrollHeight;
          const hit = new Range();
          hit.setStart(text, text.data.lastIndexOf("marsh"));
          hit.setEnd(text, text.length);
          const rect = hit.getBoundingClientRect();
          feed.scrollTop += rect.top + rect.height / 2 - (bar.top + bar.height / 2);
          const placed = hit.getBoundingClientRect();
          return placed.top >= bar.top && placed.bottom <= bar.bottom;
        });
        assert.ok(covered);
        await drawn(page);
        await fieldOf(page, say).fill("marsh");
        await counted(page, 3);
        assert.deepEqual((await findFacts(page)).inHandIn, ["current"]);
        await page.screenshot({ path: join(shots, `covered-${language}.png`) });
        await page.keyboard.press("Shift+Enter");
        await counted(page, 3, 2);
        assert.ok((await findFacts(page)).inView);
        await findOffscreen(page, fieldOf(page, say), address);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
