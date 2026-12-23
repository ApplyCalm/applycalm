// How the Workspace's feed keeps a person's place while they read back, beyond what the measured
// pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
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
  const to = feed.scrollHeight - feed.clientHeight - back;
  // A feed that cannot move sends no scroll event, and the wait below would never end.
  if (to < 0 || to === feed.scrollTop) throw new Error(`The feed has no ${back} px to read back`);
  await new Promise((resolve) => {
    feed.addEventListener("scroll", resolve, { once: true });
    feed.scrollTop = to;
  });
}

/** Whether the feed stands on the whole px at or before its true end, where following puts it. */
const atEnd = (): boolean => {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    throw new Error("The page has no feed with a list");
  const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
  return feed.scrollTop === Math.max(0, Math.floor(end));
};

/** Grows the feed's newest entry by 200 px, as a new line from the agent does. */
const growNewest = (): void => {
  const newest = document.querySelector("[data-part=feed] > ol > li:last-child");
  if (!(newest instanceof HTMLElement)) throw new Error("The page has no feed with an entry");
  newest.style.paddingBottom = "200px";
};

/** Grows the feed's newest entry by 200 px in the frame in which a move to its end arrives. */
const growOnArrival = (): void => {
  const feed = document.querySelector("[data-part=feed]");
  const newest = feed?.querySelector(":scope > ol > li:last-child");
  if (!(feed instanceof HTMLElement) || !(newest instanceof HTMLElement))
    throw new Error("The page has no feed with an entry");
  const grow = () => {
    if (feed.scrollHeight - feed.clientHeight - feed.scrollTop > 1) return;
    document.removeEventListener("scrollend", grow, true);
    newest.style.paddingBottom = "200px";
    newest.dataset["grown"] = "true";
  };
  // The capture phase comes before the feed's own listener hears that the move has ended.
  document.addEventListener("scrollend", grow, true);
};

/** Whether the entry has grown and the feed stands at the end that made. */
const followedArrival = (): boolean => {
  const feed = document.querySelector("[data-part=feed]");
  const newest = feed?.querySelector(":scope > ol > li:last-child");
  if (!(feed instanceof HTMLElement) || !(newest instanceof HTMLElement)) return false;
  const left = feed.scrollHeight - feed.clientHeight - feed.scrollTop;
  return newest.dataset["grown"] === "true" && left <= 1;
};

/** Takes 120 px from the feed's height, as a taller message box does. */
const growBox = (): void => {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  feed.style.marginBottom = "120px";
};

/**
 * Gives them back and grows the newest entry by 200 px at once, as a sent message does. The feed
 * hears of the browser's own scroll before it hears of the sizes, as it did for a helper's row.
 */
const shrinkBoxAndGrow = (): void => {
  const feed = document.querySelector("[data-part=feed]");
  const newest = feed?.querySelector(":scope > ol > li:last-child");
  if (!(feed instanceof HTMLElement) || !(newest instanceof HTMLElement))
    throw new Error("The page has no feed with an entry");
  const before = feed.scrollTop;
  feed.style.marginBottom = "";
  // Reading the place lays the page out, which moves a feed that stood at its end.
  if (feed.scrollTop === before) throw new Error("The taller feed did not move");
  newest.style.paddingBottom = "200px";
  feed.dispatchEvent(new Event("scroll"));
};

/** The id of the part of the page that has the focus. */
const focused = (): string | undefined => document.activeElement?.id;

// T3 Code's timeline offers "Scroll to end" once the person has read back from its newest entry.
for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a feed read back from its end offers Scroll to end, which goes there and follows again`,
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
        await page.getByRole("textbox", { name: say("composer.label") }).focus();
        await page.evaluate(readBack, 300);
        await shown(toEnd);
        await toEnd.click();
        await shown(toEnd, { state: "detached" });
        // The feed goes there in a smooth move, as T3 Code's, so its end comes a moment later.
        await shownWhen(page, atEnd);
        // A press with the pointer leaves the focus where the person had it, as in T3 Code.
        assert.equal(await page.evaluate(focused), "composer");
        await page.evaluate(growNewest);
        await shownWhen(page, atEnd);
        assert.equal(await toEnd.count(), 0);
        // A press with the keyboard removes the button that had the focus, which goes to the
        // message box, as the focus does when T3 Code's find bar closes.
        await page.evaluate(readBack, 300);
        await shown(toEnd);
        await toEnd.focus();
        await toEnd.press("Enter");
        await shown(toEnd, { state: "detached" });
        assert.equal(await page.evaluate(focused), "composer");
      } finally {
        await app.close();
      }
    },
  );
}

// The end the feed was sent to had moved on by the time it arrived, and it stopped following.
void test("Scroll to end follows an entry that comes as the feed arrives", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-to-end-arrival"), {
    language: "en",
    appearance: "light",
  });
  try {
    const { page } = app;
    await setPageSize(page, SMALLEST);
    await openScreen(page, "workspace/tallbird");
    const toEnd = page.getByRole("button", { name: messagesOf("en")("feed.toEnd") });
    await page.evaluate(readBack, 300);
    await shown(toEnd);
    await page.evaluate(growOnArrival);
    await toEnd.click();
    await shownWhen(page, followedArrival);
    assert.equal(await toEnd.count(), 0);
  } finally {
    await app.close();
  }
});

// The model's chip left the message box as the helper's row came, and the feed took the browser's
// own move for the person reading back.
void test("a feed at its end follows an entry that comes as the box shrinks", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-box-shrinks"), {
    language: "en",
    appearance: "light",
  });
  try {
    const { page } = app;
    await setPageSize(page, SMALLEST);
    await openScreen(page, "workspace/tallbird");
    await page.evaluate(growBox);
    await shownWhen(page, atEnd);
    await page.evaluate(shrinkBoxAndGrow);
    await shownWhen(page, atEnd);
    assert.equal(
      await page.getByRole("button", { name: messagesOf("en")("feed.toEnd") }).count(),
      0,
    );
  } finally {
    await app.close();
  }
});

// A window that grows brings the feed's end into view without a scroll (the council on 10784683).
void test(
  "Scroll to end leaves when a taller window shows the feed's end, and the feed follows again",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("workspace-to-end-resize"), {
      language: "en",
      appearance: "light",
    });
    try {
      const { page } = app;
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const toEnd = page.getByRole("button", { name: messagesOf("en")("feed.toEnd") });
      await page.evaluate(readBack, 100);
      await shown(toEnd);
      await setPageSize(page, { width: SMALLEST.width, height: SMALLEST.height + 70 });
      await shown(toEnd, { state: "detached" });
      await page.evaluate(growNewest);
      await shownWhen(page, atEnd);
    } finally {
      await app.close();
    }
  },
);

/**
 * Puts a control of the feed at the view's foot with its first 10 px showing, far from the feed's
 * end, and answers which. Chromium brings such a control to the nearest edge when it is focused.
 */
async function controlUnderView(): Promise<number> {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    throw new Error("The page has no feed with a list");
  const whole = list.getBoundingClientRect();
  const tops = [...feed.querySelectorAll("button")].map((control) => {
    const box = control.getBoundingClientRect();
    return { top: box.top - whole.top, toEnd: whole.bottom - box.bottom, height: box.height };
  });
  const index = tops.findIndex(
    ({ top, toEnd, height }) => height > 0 && top > feed.clientHeight + 10 && toEnd > 150,
  );
  const found = tops[index];
  if (found === undefined) throw new Error("The feed has no control far from both of its ends");
  await new Promise((resolve) => {
    feed.addEventListener("scroll", resolve, { once: true });
    feed.scrollTop = found.top - feed.clientHeight + 10;
  });
  return index;
}

/** Gives that control the focus, which scrolls it into view, and answers where it and the pill lie. */
async function focusControl(asked: {
  readonly index: number;
  readonly toEnd: string;
}): Promise<{ control: number; pill: number }> {
  const feed = document.querySelector("[data-part=feed]");
  const control = feed?.querySelectorAll("button")[asked.index];
  // By its words, as the turn rail's buttons lie beside the feed too.
  const pill = [...(feed?.parentElement?.querySelectorAll(":scope > div button") ?? [])].find(
    (button) => button.textContent === asked.toEnd,
  );
  if (!(control instanceof HTMLElement) || !(pill instanceof HTMLElement))
    throw new Error("The page has no such control, or no Scroll to end");
  control.focus();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return {
    control: control.getBoundingClientRect().bottom,
    pill: pill.getBoundingClientRect().top,
  };
}

void test(
  "a control the keyboard reaches in the feed stays clear of Scroll to end",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("workspace-to-end-clear"), {
      language: "en",
      appearance: "light",
    });
    try {
      const { page } = app;
      await setPageSize(page, SMALLEST);
      await openScreen(page, "workspace/tallbird");
      const index = await page.evaluate(controlUnderView);
      const toEnd = messagesOf("en")("feed.toEnd");
      await shown(page.getByRole("button", { name: toEnd }));
      const { control, pill } = await page.evaluate(focusControl, { index, toEnd });
      assert.ok(control <= pill, `the control ends at ${control}, under the button at ${pill}`);
    } finally {
      await app.close();
    }
  },
);

// A drawn state kept the feed of the state before it, with its place (the council on 10784683).
void test("a drawn state of a run opens on its newest entry", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-to-end-state"), {
    language: "en",
    appearance: "light",
  });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await setPageSize(page, SMALLEST);
    await openScreen(page, "workspace/kestrel/agent");
    const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
    await page.evaluate(readBack, 100);
    await shown(toEnd);
    await openScreen(page, "workspace/kestrel/reading");
    await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }));
    assert.equal(await toEnd.count(), 0);
    assert.equal(await page.evaluate(atEnd), true);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
