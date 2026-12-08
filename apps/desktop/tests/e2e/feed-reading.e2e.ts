// How the Workspace's feed keeps a person's place while they read back, beyond what the measured
// pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const SMALLEST = { width: 960, height: 640 } as const;

/**
 * Scrolls the feed `back` px from its end, as a person does, then grows its first entry, which
 * lies above the view, by 200 px. Answers how far the newest entry moved in the view.
 */
async function growAboveWhileReading(back: number): Promise<number> {
  const feed = document.querySelector("[data-part=feed]");
  const first = feed?.querySelector(":scope > ol > li:first-child");
  const newest = feed?.querySelector(":scope > ol > li:last-child");
  if (
    !(feed instanceof HTMLElement) ||
    !(first instanceof HTMLElement) ||
    !(newest instanceof HTMLElement)
  )
    throw new Error("The page has no feed with two entries");
  await new Promise((resolve) => {
    feed.addEventListener("scroll", resolve, { once: true });
    feed.scrollTop = feed.scrollHeight - feed.clientHeight - back;
  });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (first.getBoundingClientRect().bottom > feed.getBoundingClientRect().top)
    throw new Error("The first entry is still in view");
  const before = newest.getBoundingClientRect().top;
  first.style.paddingBottom = "200px";
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return newest.getBoundingClientRect().top - before;
}

// With scroll anchoring off for the whole feed, a change above the entry a person was reading
// moved that entry, once the feed had stopped following (CodeRabbit on pull request 24).
void test("an entry the person reads stays put when one above it grows", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-reading"), {
    language: "en",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, SMALLEST);
    await openScreen(app.page, "workspace/tallbird");
    assert.equal(await app.page.evaluate(growAboveWhileReading, 120), 0);
  } finally {
    await app.close();
  }
});

/** Scrolls the feed `back` px from its end, as a person does. */
async function readBack(back: number): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  await new Promise((resolve) => {
    feed.addEventListener("scroll", resolve, { once: true });
    feed.scrollTop = feed.scrollHeight - feed.clientHeight - back;
  });
}

/** How far the feed is from its end, in whole px. */
const fromEnd = (): number => {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  return Math.round(feed.scrollHeight - feed.clientHeight - feed.scrollTop);
};

// T3 Code's timeline offers "Scroll to end" once the person has read back from its newest entry.
for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a feed read back from its end offers Scroll to end, which goes there`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`workspace-to-end-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, SMALLEST);
        await openScreen(page, "workspace/tallbird");
        const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
        assert.equal(await toEnd.count(), 0);
        await page.evaluate(readBack, 300);
        await shown(toEnd);
        await toEnd.click();
        await shown(toEnd, { state: "detached" });
        // The feed's end is the whole px at or before its true end, which can lie between two.
        assert.ok((await page.evaluate(fromEnd)) <= 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
