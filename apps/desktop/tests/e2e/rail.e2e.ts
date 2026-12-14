// The turn rail at the start edge of the Workspace's feed, as T3 Code's TimelineMinimap: a mark
// for each place the person spoke or was asked, lit while its turn is in view, which goes there.
// It keeps pictures of the rail in apps/desktop/dist/e2e/rail.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts rail
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { addToFeed, drawn, fieldOf, openFind } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { arrived, railFacts, scrolledTo } from "./rail-steps.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "rail");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const say = messagesOf("en");

type Page = Awaited<ReturnType<typeof startApp>>["page"];

/** Runs `steps` on a drawn screen of a light, English app. */
async function onScreen(
  name: string,
  screen: string,
  steps: (page: Page) => Promise<void>,
): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await openScreen(app.page, screen);
    await steps(app.page);
  } finally {
    await app.close();
  }
}

void test("the rail marks each place the person spoke or was asked", LIMIT, async () => {
  await onScreen("rail-marks", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    const facts = await railFacts(page);
    // The person's link, then the site, fit, CV and question cards.
    assert.deepEqual(facts.entries, [0, 2, 4, 6, 9]);
    // At rest each strip lies in the feed's inset, clear of its words.
    const edges = await page.evaluate(() => {
      const list = document.querySelector("[data-part=feed] > ol > li");
      const strips = [...document.querySelectorAll("[data-part=rail] [data-mark]")];
      return {
        button: document.querySelector("[data-part=rail-marks]")?.getBoundingClientRect().width,
        words: Math.round(list?.getBoundingClientRect().left ?? Number.NaN),
        strips: strips.map((strip) => Math.round(strip.getBoundingClientRect().right)),
      };
    });
    for (const strip of edges.strips) assert.ok(strip <= edges.words, `${strip} > ${edges.words}`);
    // The pointer's strip is T3 Code's for a narrow inset: no wider than the strips at rest.
    assert.equal(edges.button, 8);
  });
});

void test("a feed with one mark has no rail", LIMIT, async () => {
  await onScreen("rail-none", "workspace/kestrel", async (page) => {
    await shown(page.locator("[data-part=feed]"));
    assert.equal((await railFacts(page)).shows, false);
  });
});

void test("the marks of the turns in view are lit", LIMIT, async () => {
  await onScreen("rail-lit", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    const end = await railFacts(page);
    assert.ok(end.top > 0, "the feed is no taller than its view");
    assert.equal(end.lit.at(-1), true);
    assert.equal(end.lit[0], false);
    await scrolledTo(page, 0);
    const start = await railFacts(page);
    assert.equal(start.lit[0], true);
    assert.equal(start.lit.at(-1), false);
  });
});

void test(
  "a press on a mark brings its entry 24 px under the feed's top and stops following",
  LIMIT,
  async () => {
    await onScreen("rail-press", "workspace/saffron", async (page) => {
      await shown(page.locator("[data-part=rail]"));
      const before = await railFacts(page);
      assert.ok(before.fromEnd <= 1, "the feed opens at its end");
      const second = before.at[1];
      assert.ok(second !== undefined);
      await page.mouse.click(second.x, second.y);
      await arrived(page, 1, 24);
      const there = await railFacts(page);
      await addToFeed(page, "<p>a line that came later</p>");
      await drawn(page);
      assert.equal((await railFacts(page)).top, there.top);
      await shown(page.getByRole("button", { name: say("feed.toEnd") }));
    });
  },
);

/** Presses the strip at `strip`, and adds an entry to the feed at the first scroll that follows. */
function pressAsItGrows(strip: number): void {
  const feed = document.querySelector("[data-part=feed]");
  const marks = document.querySelector("[data-part=rail-marks]");
  const box = marks?.querySelectorAll("[data-mark]")[strip]?.getBoundingClientRect();
  if (feed === null || marks === null || box === undefined) throw new Error("The page has no rail");
  feed.addEventListener(
    "scroll",
    () => {
      const entry = document.createElement("li");
      entry.textContent = "a line that came as the feed moved";
      feed.firstElementChild?.append(entry);
    },
    { once: true },
  );
  marks.dispatchEvent(
    new MouseEvent("click", { bubbles: true, detail: 1, clientX: box.x + 1, clientY: box.y + 1 }),
  );
}

void test("a feed that grows as a mark is pressed still goes to the mark", LIMIT, async () => {
  await onScreen("rail-grows", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    await page.evaluate(pressAsItGrows, 1);
    await arrived(page, 1, 24);
    await shown(page.getByRole("button", { name: say("feed.toEnd") }));
  });
});

/** Presses the strip at `strip` and reads at once how far under the feed's top its entry starts. */
function pressAndRead(strip: number): number {
  const feed = document.querySelector("[data-part=feed]");
  const marks = document.querySelector("[data-part=rail-marks]");
  const mark = marks?.querySelectorAll("[data-mark]")[strip];
  const box = mark?.getBoundingClientRect();
  if (feed === null || marks === null || box === undefined) throw new Error("The page has no rail");
  marks.dispatchEvent(
    new MouseEvent("click", { bubbles: true, detail: 1, clientX: box.x + 1, clientY: box.y + 1 }),
  );
  const entry = feed.querySelector(
    `ol > li:nth-child(${Number(mark?.getAttribute("data-mark")) + 1})`,
  );
  if (entry === null) throw new Error("The mark has no entry");
  return Math.round(entry.getBoundingClientRect().top - feed.getBoundingClientRect().top);
}

void test("a press moves the feed smoothly, and at once under reduced motion", LIMIT, async () => {
  await onScreen("rail-motion", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    assert.notEqual(await page.evaluate(pressAndRead, 1), 24);
    await arrived(page, 1, 24);
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await page.evaluate(pressAndRead, 2), 24);
  });
});

void test("with find open a press brings the entry under the bar", LIMIT, async () => {
  await onScreen("rail-find", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    await openFind(page, say);
    const second = (await railFacts(page)).at[1];
    assert.ok(second !== undefined);
    await page.mouse.click(second.x, second.y);
    // The bar ends 52 px under the feed's top, and the feed keeps 64 px for it.
    await arrived(page, 1, 64);
  });
});

const PERSON =
  "Apply to this one. They will care about payments, so lead with the checkout work at Lumen Atlas.";
const QUESTION = "Describe your experience with PCI DSS or other payment compliance work.";

void test("the keyboard walks the marks, reads each one and goes to it", LIMIT, async () => {
  await onScreen("rail-keys", "workspace/saffron", async (page) => {
    const marks = page.locator("[data-part=rail-marks]");
    const preview = page.locator("[data-part=rail-preview]");
    await shown(marks);
    await marks.focus();
    await shown(preview);
    await page.keyboard.press("Home");
    await shown(page.getByRole("button", { name: say("rail.goTo", { text: PERSON }) }));
    assert.equal(await preview.textContent(), PERSON);
    await page.keyboard.press("ArrowDown");
    await shown(
      page.getByRole("button", { name: say("rail.goTo", { text: say("site.confirmed") }) }),
    );
    assert.equal(await preview.textContent(), `${say("site.confirmed")}jobs.lever.co`);
    await page.keyboard.press("End");
    await shown(
      page.getByRole("button", { name: say("rail.goTo", { text: say("question.title") }) }),
    );
    assert.equal(await preview.textContent(), `${say("question.title")}${QUESTION}`);
    await page.keyboard.press("ArrowDown");
    assert.equal(await preview.textContent(), `${say("question.title")}${QUESTION}`);
    await page.keyboard.press("ArrowUp");
    await shown(page.getByRole("button", { name: say("rail.goTo", { text: say("cv.title") }) }));
    // A card with no words of its own shows the agent's last words of its turn.
    assert.match(
      (await preview.textContent()) ?? "",
      /^CV changesThis question needs your own words/,
    );
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await page.screenshot({ path: join(shots, "rail-keys.png") });
    await page.keyboard.press("Enter");
    await arrived(page, 1, 24);
    // Space goes too, and its key going up presses nothing.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");
    await arrived(page, 2, 24);
  });
});

void test("a press with no pointer goes to the mark the button names", LIMIT, async () => {
  await onScreen("rail-no-pointer", "workspace/saffron", async (page) => {
    const marks = page.locator("[data-part=rail-marks]");
    await shown(marks);
    await marks.focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await shown(
      page.getByRole("button", { name: say("rail.goTo", { text: say("site.confirmed") }) }),
    );
    // A screen reader's press is a click that says no place.
    await marks.evaluate((button) => (button instanceof HTMLElement ? button.click() : undefined));
    await arrived(page, 1, 24);
    assert.equal(await marks.evaluate((button) => document.activeElement === button), true);
  });
});

void test("Escape closes an open preview and leaves find open", LIMIT, async () => {
  await onScreen("rail-escape", "workspace/saffron", async (page) => {
    const marks = page.locator("[data-part=rail-marks]");
    const preview = page.locator("[data-part=rail-preview]");
    await shown(marks);
    await openFind(page, say);
    await marks.focus();
    await shown(preview);
    await page.keyboard.press("Escape");
    await shown(preview, { state: "detached" });
    await shown(fieldOf(page, say));
    assert.equal(await marks.evaluate((button) => button === document.activeElement), true);
  });
});

/** Waits until the strips are as wide as `widths`, each in px, joined by commas. */
const widened = (page: Page, widths: string) =>
  shownWhen(
    page,
    ({ widths: asked }) =>
      [...document.querySelectorAll("[data-part=rail] [data-mark]")]
        .map((strip) => Math.round(strip.getBoundingClientRect().width))
        .join(",") === asked,
    { widths },
  );

/** Whether the preview lies inside the feed's box, from side to side. */
const previewInside = (page: Page) =>
  page.evaluate(() => {
    const feed = document.querySelector("[data-part=feed]")?.getBoundingClientRect();
    const card = document.querySelector("[data-part=rail-preview]")?.getBoundingClientRect();
    if (feed === undefined || card === undefined) throw new Error("The page has no preview");
    return card.left >= feed.left && card.right <= feed.right && card.width > 0;
  });

void test(
  "under the pointer a mark grows, its neighbours grow less, and a preview opens",
  LIMIT,
  async () => {
    await onScreen("rail-lens", "workspace/saffron", async (page) => {
      await shown(page.locator("[data-part=rail]"));
      const { at, widths } = await railFacts(page);
      assert.deepEqual(widths, [8, 8, 8, 8, 8]);
      const [first, , third] = at;
      assert.ok(first !== undefined && third !== undefined);
      await page.mouse.move(third.x, third.y);
      await widened(page, "10,16,24,16,10");
      const preview = page.locator("[data-part=rail-preview]");
      await shown(preview);
      assert.match((await preview.textContent()) ?? "", new RegExp(`^${say("fit.title")}`));
      assert.equal(await previewInside(page), true);
      await page.screenshot({ path: join(shots, "rail-en-light.png") });
      await page.mouse.move(first.x, first.y);
      await widened(page, "24,16,10,8,8");
      assert.equal(await preview.textContent(), PERSON);
      // The pointer leaves for the feed's words, and the rail is at rest again.
      await page.mouse.move(first.x + 200, first.y);
      await shown(preview, { state: "detached" });
      await widened(page, "8,8,8,8,8");
      await page.screenshot({ path: join(shots, "rail-at-rest.png") });
    });
  },
);

void test("Previous turn and Next turn step from the mark in hand", LIMIT, async () => {
  await onScreen("rail-steps", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    const previous = page.getByRole("button", { name: say("rail.previous") });
    const next = page.getByRole("button", { name: say("rail.next") });
    // The feed opens at its end, where nothing comes next.
    assert.equal(await next.isDisabled(), true);
    assert.equal(await previous.isDisabled(), false);
    await scrolledTo(page, 0);
    await shownWhen(
      page,
      () => document.querySelector("[data-part=rail-marks]")?.getAttribute("data-current") === "0",
    );
    assert.equal(await previous.isDisabled(), true);
    // Beside so narrow a strip they are the keyboard's, as T3 Code's, and let the pointer through.
    const pointer = await next.evaluate((button) => getComputedStyle(button).pointerEvents);
    assert.equal(pointer, "none");
    await next.focus();
    await next.press("Enter");
    await arrived(page, 1, 24);
    await next.press("Enter");
    await arrived(page, 2, 24);
    await previous.focus();
    await previous.press("Enter");
    await arrived(page, 1, 24);
  });
});

/** Takes away the entry between the first two marks, and answers where the first entry ends. */
function firstTwoTogether(): number {
  const feed = document.querySelector("[data-part=feed]");
  const [first, between] = feed?.querySelectorAll("ol > li") ?? [];
  if (!(feed instanceof HTMLElement) || !(between instanceof HTMLElement) || first === undefined)
    throw new Error("The feed has no two entries");
  between.style.display = "none";
  return Math.round(first.getBoundingClientRect().bottom - feed.getBoundingClientRect().top);
}

void test(
  "the mark a press went to is in hand while the one before it still shows",
  LIMIT,
  async () => {
    await onScreen("rail-in-hand", "workspace/saffron", async (page) => {
      await shown(page.locator("[data-part=rail]"));
      await page.evaluate(firstTwoTogether);
      await page.evaluate(pressAndRead, 1);
      await arrived(page, 1, 24);
      // The first mark's entry ends in the 24 px above, in view, and is not the one in hand.
      const ends = await page.evaluate(firstTwoTogether);
      assert.ok(ends > 0 && ends < 24, `the first entry ends at ${ends}`);
      await shownWhen(
        page,
        () =>
          document.querySelector("[data-part=rail-marks]")?.getAttribute("data-current") === "1",
      );
    });
  },
);

void test("the wheel over the rail scrolls the feed", LIMIT, async () => {
  await onScreen("rail-wheel", "workspace/saffron", async (page) => {
    await shown(page.locator("[data-part=rail]"));
    const before = await railFacts(page);
    const [first] = before.at;
    assert.ok(first !== undefined && before.top > 300);
    await page.mouse.move(first.x, first.y);
    await page.mouse.wheel(0, -240);
    await shownWhen(
      page,
      ({ top }) => Math.round(document.querySelector("[data-part=feed]")?.scrollTop ?? -1) === top,
      { top: before.top - 240 },
    );
  });
});

void test("in Arabic and dark the rail lies at the feed's start edge", LIMIT, async () => {
  const app = await startApp(freshFolder("rail-ar-dark"), { language: "ar", appearance: "dark" });
  try {
    const { page } = app;
    await openScreen(page, "workspace/saffron");
    await shown(page.locator("[data-part=rail]"));
    const edges = await page.evaluate(() => {
      const feed = document.querySelector("[data-part=feed]")?.getBoundingClientRect();
      const strips = [...document.querySelectorAll("[data-part=rail] [data-mark]")];
      return {
        feed: Math.round(feed?.right ?? Number.NaN),
        strips: strips.map((strip) => Math.round(strip.getBoundingClientRect().right)),
      };
    });
    assert.deepEqual(edges.strips, [edges.feed, edges.feed, edges.feed, edges.feed, edges.feed]);
    const third = (await railFacts(page)).at[2];
    assert.ok(third !== undefined);
    await page.mouse.move(third.x, third.y);
    await widened(page, "10,16,24,16,10");
    await shown(page.locator("[data-part=rail-preview]"));
    assert.equal(await previewInside(page), true);
    await page.screenshot({ path: join(shots, "rail-ar-dark.png") });
  } finally {
    await app.close();
  }
});

void test(
  "the status menu opens in line with the feed's column, clear of the rail",
  LIMIT,
  async () => {
    await onScreen("rail-status-menu", "workspace/saffron", async (page) => {
      await shown(page.locator("[data-part=rail]"));
      await page.locator("[data-part=status]").click();
      await shown(page.locator("[data-part=picker]"));
      const starts = await page.evaluate(() => ({
        menu: Math.round(
          document.querySelector("[data-part=picker]")?.getBoundingClientRect().left ?? -1,
        ),
        column: Math.round(
          document.querySelector("[data-part=feed] > ol > li")?.getBoundingClientRect().left ?? -2,
        ),
      }));
      assert.equal(starts.menu, starts.column);
      await page.screenshot({ path: join(shots, "rail-status-menu.png") });
    });
  },
);

void test("the app was never in front", () => {
  neverInFront();
});
