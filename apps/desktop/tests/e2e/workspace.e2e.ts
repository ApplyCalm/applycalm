// How the Workspace preview behaves, beyond what the measured pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { WORKING_ON } from "../../src/renderer/preview/data/index.ts";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;
const APPLICATIONS = [
  "fernbrook",
  "kestrel",
  "saffron",
  "tallbird",
  "orchard",
  "waha",
  "brightwater",
] as const;

interface FeedPlace {
  /** How far the feed is scrolled from its top. */
  readonly top: number;
  /** How far the newest entry ends below the feed's visible box. */
  readonly below: number;
}

/** Grows the feed's newest entry by `growth` px, or scrolls the feed back to its top at -1. */
function changeFeed(growth: number): Promise<FeedPlace> {
  const feed = document.querySelector("[data-part=feed]");
  const newest = feed?.querySelector(":scope > ol > li:last-child");
  if (!(feed instanceof HTMLElement) || !(newest instanceof HTMLElement))
    return Promise.reject(new Error("The page has no feed with an entry"));
  if (growth < 0) feed.scrollTop = 0;
  else newest.style.paddingBottom = `${growth}px`;
  return new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        resolve({
          top: feed.scrollTop,
          below: newest.getBoundingClientRect().bottom - feed.getBoundingClientRect().bottom,
        }),
      ),
    );
  });
}

/** Scrolls the feed to `top`, as a person does, and waits for its scroll event. */
function scrollFeedTo(top: number): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) return Promise.reject(new Error("The page has no feed"));
  return new Promise((resolve) => {
    feed.addEventListener("scroll", () => resolve(), { once: true });
    feed.scrollTop = top;
  });
}

void test("each activity feed opens on its newest entry", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-feed"), {
    language: "en",
    appearance: "light",
  });
  try {
    const places: string[] = [];
    for (const size of SIZES) {
      await setPageSize(app.page, size);
      for (const id of APPLICATIONS) {
        await openScreen(app.page, `workspace/${id}`);
        const { below } = await app.page.evaluate(changeFeed, 0);
        places.push(`${id} at ${size.width} px: ${below > 0 ? `${below} px below` : "in view"}`);
      }
    }
    assert.deepEqual(
      places.filter((place) => !place.endsWith("in view")),
      [],
    );
  } finally {
    await app.close();
  }
});

// Late fonts and a live run both make the feed taller after it opened.
void test(
  "a feed follows its newest entry as it grows, until the person scrolls back",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("workspace-follow"), {
      language: "en",
      appearance: "light",
    });
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/tallbird");
      const grown = await app.page.evaluate(changeFeed, 120);
      assert.ok(grown.below <= 0, `the newest entry ends ${grown.below} px below the view`);
      await app.page.evaluate(changeFeed, -1);
      const reading = await app.page.evaluate(changeFeed, 240);
      assert.equal(reading.top, 0);
    } finally {
      await app.close();
    }
  },
);

// The place the feed put itself was read as its own scroll, even after the person had left it.
void test("a feed follows again once the person scrolls back to its end", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-return"), {
    language: "en",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace/tallbird");
    const { top: end } = await app.page.evaluate(changeFeed, 0);
    await app.page.evaluate(scrollFeedTo, 0);
    await app.page.evaluate(scrollFeedTo, end);
    const grown = await app.page.evaluate(changeFeed, 240);
    assert.ok(grown.below <= 0, `the newest entry ends ${grown.below} px below the view`);
  } finally {
    await app.close();
  }
});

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
    await setPageSize(app.page, SIZES[1]);
    await openScreen(app.page, "workspace/tallbird");
    assert.equal(await app.page.evaluate(growAboveWhileReading, 120), 0);
  } finally {
    await app.close();
  }
});

/**
 * Grows the newest entry by 120 px, then by 200 px more just after the feed has followed the
 * first growth and before its scroll event arrives, as late fonts can. A second observer runs
 * after the feed's own. Answers how far the newest entry ends below the feed's visible box.
 */
function growWhileFollowing(): Promise<number> {
  const feed = document.querySelector("[data-part=feed]");
  const newest = feed?.querySelector(":scope > ol > li:last-child");
  if (!(feed instanceof HTMLElement) || !(newest instanceof HTMLElement))
    return Promise.reject(new Error("The page has no feed with an entry"));
  newest.style.paddingBottom = "120px";
  const later = new ResizeObserver(() => {
    later.disconnect();
    newest.style.paddingBottom = "320px";
  });
  later.observe(newest);
  return new Promise((resolve) => {
    const settle = (frames: number) =>
      frames === 0
        ? resolve(newest.getBoundingClientRect().bottom - feed.getBoundingClientRect().bottom)
        : requestAnimationFrame(() => settle(frames - 1));
    settle(4);
  });
}

// The feed's own scroll event read a feed that had grown since, and stopped following. Once the
// measured pass found Tallbird's feed at its top in Arabic (PROGRESS, Next 14).
void test(
  "a feed keeps following when it grows again before its own scroll arrives",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("workspace-race"), {
      language: "en",
      appearance: "light",
    });
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/tallbird");
      const below = await app.page.evaluate(growWhileFollowing);
      assert.ok(below <= 0, `the newest entry ends ${below} px below the view`);
    } finally {
      await app.close();
    }
  },
);

/**
 * Where the feed's scroll stands, and its true end, which can fall between two pixels. The feed
 * places itself from a ResizeObserver, which runs before a frame is drawn, so it waits two frames.
 */
function feedEnd(): Promise<{ readonly top: number; readonly end: number }> {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    return Promise.reject(new Error("The page has no feed with a list"));
  return new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
        resolve({ top: feed.scrollTop, end });
      }),
    );
  });
}

// A feed placed past its true end, as scrollTop = scrollHeight places it, was pulled back a pixel
// in some runs and not others, so the measured pass's pictures differed.
void test("a feed opens on the whole pixel at or before its true end", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-end"), {
    language: "en",
    appearance: "light",
  });
  try {
    const wrong: string[] = [];
    for (const size of SIZES) {
      await setPageSize(app.page, size);
      for (const id of APPLICATIONS) {
        await openScreen(app.page, `workspace/${id}`);
        const { top, end } = await app.page.evaluate(feedEnd);
        const whole = Math.max(0, Math.floor(end));
        wrong.push(...(top === whole ? [] : [`${id} at ${size.width} px: ${top} for ${end}`]));
      }
    }
    assert.deepEqual(wrong, []);
  } finally {
    await app.close();
  }
});

/** How far the text of the page's heading stops short of the page's start edge. */
function headingShortOfStart(): number {
  const heading = document.querySelector("h1");
  if (heading === null) throw new Error("The page has no heading");
  const range = document.createRange();
  range.selectNodeContents(heading);
  const text = range.getBoundingClientRect();
  const box = heading.getBoundingClientRect();
  const rtl = getComputedStyle(document.body).direction === "rtl";
  return rtl ? box.right - text.right : text.left - box.left;
}

void test("in Arabic, an English role starts at the start edge", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-arabic"), {
    language: "ar",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace/orchard");
    assert.ok((await app.page.evaluate(headingShortOfStart)) <= 1, "the heading starts elsewhere");
  } finally {
    await app.close();
  }
});

/**
 * How far the first letter of each margin note on the CV lies from the note's start edge, in
 * the app's direction. A note is the app's own words, whatever the CV's language.
 */
function notesShortOfStart(): number[] {
  const rtl = getComputedStyle(document.body).direction === "rtl";
  return [...document.querySelectorAll("[data-note]")].map((note) => {
    const first = document.createTreeWalker(note, NodeFilter.SHOW_TEXT).nextNode();
    if (first === null) return Number.POSITIVE_INFINITY;
    const range = document.createRange();
    range.setStart(first, 0);
    range.setEnd(first, 1);
    const letter = range.getBoundingClientRect();
    const box = note.getBoundingClientRect();
    return rtl ? box.right - letter.right : letter.left - box.left;
  });
}

void test("a CV's margin notes read in the app's direction, whatever the CV's", LIMIT, async () => {
  const cases = [
    { language: "en", screen: "workspace/waha" },
    { language: "ar", screen: "workspace/tallbird" },
  ] as const;
  for (const { language, screen } of cases) {
    const app = await startApp(freshFolder(`workspace-notes-${language}`), {
      language,
      appearance: "light",
    });
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, screen);
      const notes = await app.page.evaluate(notesShortOfStart);
      assert.ok(notes.length > 0, `${screen} shows no margin note`);
      assert.deepEqual(
        notes.filter((short) => short > 1),
        [],
        `${screen} in ${language}`,
      );
    } finally {
      await app.close();
    }
  }
});

/**
 * How far the person's message stops short of the feed's end edge, and how far it keeps from
 * the start edge, as a share of the feed's width.
 */
function personMessage(): { readonly short: number; readonly startGap: number } {
  const message = document.querySelector("[data-from=person]");
  const list = document.querySelector("[data-part=feed] ol");
  if (message === null || list === null) throw new Error("The feed shows no message from you");
  const rtl = getComputedStyle(document.body).direction === "rtl";
  const box = message.getBoundingClientRect();
  const style = getComputedStyle(list);
  const area = list.getBoundingClientRect();
  const end = rtl
    ? area.left + parseFloat(style.paddingLeft)
    : area.right - parseFloat(style.paddingRight);
  const short = rtl ? box.left - end : end - box.right;
  const startGap = (rtl ? area.right - box.right : box.left - area.left) / area.width;
  return { short, startGap };
}

void test("a message the person wrote sits at the feed's end edge", LIMIT, async () => {
  for (const language of ["en", "ar"] as const) {
    const app = await startApp(freshFolder(`workspace-person-${language}`), {
      language,
      appearance: "light",
    });
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/saffron");
      await app.page.locator("[data-from=person]").scrollIntoViewIfNeeded();
      const { short, startGap } = await app.page.evaluate(personMessage);
      assert.ok(short <= 1, `${language}: ${short} px short of the end edge`);
      assert.ok(startGap >= 0.1, `${language}: only ${startGap} of the width from the start`);
    } finally {
      await app.close();
    }
  }
});

void test("the Working on heading counts its applications", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-count"), {
    language: "en",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace");
    const name = `Working on ${WORKING_ON.length}`;
    assert.equal(await app.page.getByRole("navigation", { name }).count(), 1);
  } finally {
    await app.close();
  }
});

void test(
  "an application whose posting closed leaves Working on, and asks nothing of the person",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("workspace-closed"), {
      language: "en",
      appearance: "light",
    });
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/brightwater");
      const rows = await app.page
        .locator("[data-part=sidebar] a[href^='#preview/workspace/']")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
      assert.equal(rows.length, WORKING_ON.length);
      assert.ok(!rows.includes("#preview/workspace/brightwater"), "it is still in Working on");
      assert.equal(
        await app.page.locator("h1").textContent(),
        "Frontend Engineer, Customer Portal",
      );
      const header = app.page.locator("[data-part=agent] header");
      assert.equal(await header.locator("[data-posting]").textContent(), "Posting closed");
      assert.equal(await header.locator("button.bg-accent").count(), 0, "a main action");
      const newest = app.page.locator("[data-part=feed] > ol > li:last-child");
      assert.match((await newest.textContent()) ?? "", /The posting closed/);
    } finally {
      await app.close();
    }
  },
);

void test(
  "an employer's page keeps its own light colours when the app is dark",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("workspace-site-dark"), {
      language: "en",
      appearance: "dark",
    });
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/saffron");
      const page = await app.page
        .locator("[data-part=page]")
        .evaluate((site) => getComputedStyle(site).backgroundColor);
      const frame = await app.page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      assert.notEqual(page, frame, "the page took the app's dark colour");
      assert.equal(page, "rgb(255, 253, 248)");
    } finally {
      await app.close();
    }
  },
);

const NEW_WORDS = {
  en: {
    addJob: "Add job",
    title: "New application",
    ask: "Paste a job link, or name a company and role",
    driving: "You have control",
    address: "Address",
    back: "Back",
    newTab: "New tab",
  },
  ar: {
    addJob: "إضافة وظيفة",
    title: "طلب جديد",
    ask: "الصق رابط وظيفة، أو اكتب اسم الشركة والوظيفة",
    driving: "التحكم لك",
    address: "العنوان",
    back: "رجوع",
    newTab: "علامة تبويب جديدة",
  },
} as const;

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Add job opens a new application that asks for the job`,
    LIMIT,
    async () => {
      const words = NEW_WORDS[language];
      const app = await startApp(freshFolder(`workspace-new-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await setPageSize(app.page, SIZES[0]);
        await openScreen(app.page, "applications");
        await app.page.getByRole("button", { name: words.addJob }).click();
        await app.page.waitForFunction(() => location.hash === "#preview/workspace/new");
        assert.equal(await app.page.locator("h1").textContent(), words.title);
        const sidebar = app.page.locator("[data-part=sidebar]");
        const open = sidebar.locator("[aria-current=page][href^='#preview/workspace/']");
        assert.equal(await open.count(), 0, "a Working on row is open");
        assert.equal(await app.page.locator("#composer").getAttribute("placeholder"), words.ask);
        const browser = app.page.locator("[data-part=browser]");
        assert.equal(await browser.getByRole("status").textContent(), words.driving);
        const colour = (name: string) =>
          browser
            .locator(`button[aria-label="${name}"]`)
            .evaluate((button) => getComputedStyle(button).color);
        assert.notEqual(await colour(words.back), await colour(words.newTab), "back looks enabled");
        const address = browser.getByRole("textbox", { name: words.address });
        await address.fill("jobs.example.test/support-engineer");
        assert.equal(await address.inputValue(), "jobs.example.test/support-engineer");
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
