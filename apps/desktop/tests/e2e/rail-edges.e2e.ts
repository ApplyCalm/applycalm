// The turn rail where its keys, its steps and its preview meet an edge: no mark in hand, a mark
// under the view, a short feed, a long address, a drag. It keeps pictures in
// apps/desktop/dist/e2e/rail-edges.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts rail-edges
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { closed, drawn, fieldOf, openFind } from "./find-steps.ts";
import { messagesOf } from "./messages.ts";
import { arrived, inHand, railFacts, scrolledTo, stepShows } from "./rail-steps.ts";

const neverInFront = watchFront();
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "rail-edges",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const say = messagesOf("en");
const goTo = (key: string) => say("rail.goTo", { text: say(key) });

type Page = Awaited<ReturnType<typeof startApp>>["page"];

/** Runs `steps` on Saffron's Workspace, which has five marks, in a light, English app. */
async function onSaffron(name: string, steps: (page: Page) => Promise<void>): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await openScreen(app.page, "workspace/saffron");
    await shown(app.page.locator("[data-part=rail]"));
    await steps(app.page);
  } finally {
    await app.close();
  }
}

/** Presses the strip at `strip` with the pointer, and takes the pointer off the rail. */
async function press(page: Page, strip: number): Promise<void> {
  const place = (await railFacts(page)).at[strip];
  assert.ok(place !== undefined);
  await page.mouse.click(place.x, place.y);
  await page.mouse.move(place.x + 300, place.y);
}

const focused = (page: Page, name: string) =>
  page.evaluate((label) => document.activeElement?.getAttribute("aria-label") === label, name);

void test("after Escape the keys act on the mark the button names", LIMIT, async () => {
  await onSaffron("rail-after-escape", async (page) => {
    const marks = page.locator("[data-part=rail-marks]");
    const preview = page.locator("[data-part=rail-preview]");
    await press(page, 2);
    await arrived(page, 2, 24);
    await inHand(page, 2);
    await marks.focus();
    await shown(preview);
    await page.keyboard.press("Escape");
    await shown(preview, { state: "detached" });
    await shown(page.getByRole("button", { name: goTo("fit.title") }));
    // An arrow steps from the mark the button names, and not from the first.
    await page.keyboard.press("ArrowDown");
    await shown(page.getByRole("button", { name: goTo("cv.title") }));
    await page.keyboard.press("Escape");
    await shown(page.getByRole("button", { name: goTo("fit.title") }));
    const { top } = await railFacts(page);
    await scrolledTo(page, top + 60);
    await inHand(page, 2);
    await page.keyboard.press("Enter");
    await arrived(page, 2, 24);
    await scrolledTo(page, top + 60);
    await page.keyboard.press("Space");
    await arrived(page, 2, 24);
    assert.equal(await preview.count(), 0);
  });
});

void test("a step that turns itself off keeps the keyboard's focus", LIMIT, async () => {
  await onSaffron("rail-step-focus", async (page) => {
    const previous = page.getByRole("button", { name: say("rail.previous") });
    const next = page.getByRole("button", { name: say("rail.next") });
    // At rest the steps do not show.
    await stepShows(page, say("rail.previous"), false);
    await stepShows(page, say("rail.next"), false);
    await press(page, 1);
    await arrived(page, 1, 24);
    await inHand(page, 1);
    await page.locator("[data-part=rail-marks]").focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await focused(page, say("rail.previous")), true);
    await stepShows(page, say("rail.previous"), true);
    await stepShows(page, say("rail.next"), true);
    await page.screenshot({ path: join(shots, "rail-step-focus.png") });
    await page.keyboard.press("Enter");
    await inHand(page, 0);
    await shownWhen(page, () => document.querySelector("[data-part=feed]")?.scrollTop === 0);
    // Nothing comes before the first mark, and the focus is still on the step that says so.
    assert.deepEqual(
      {
        off: await previous.getAttribute("aria-disabled"),
        focused: await focused(page, say("rail.previous")),
      },
      { off: "true", focused: true },
    );
    await page.keyboard.press("Enter");
    await drawn(page);
    assert.equal((await railFacts(page)).top, 0);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.equal(await focused(page, say("rail.next")), true);
    assert.equal(await next.getAttribute("aria-disabled"), null);
    // The rail lies on the pane's edge, so a step's focus ring is drawn inside it.
    const ring = await next.evaluate((button) => getComputedStyle(button).outlineOffset);
    assert.equal(ring, "-2px");
    await page.keyboard.press("Enter");
    await arrived(page, 1, 24);
  });
});

void test(
  "Next turn goes to the first mark while every mark lies under the view",
  LIMIT,
  async () => {
    await onSaffron("rail-under-view", async (page) => {
      const next = page.getByRole("button", { name: say("rail.next") });
      await page.locator("[data-part=feed] > ol").evaluate((list) => {
        if (list instanceof HTMLElement) list.style.paddingTop = "2000px";
      });
      await scrolledTo(page, 0);
      await inHand(page, -1);
      assert.equal(await next.isDisabled(), false);
      await next.focus();
      await page.keyboard.press("Enter");
      await arrived(page, 0, 24);
    });
  },
);

void test(
  "a preview keeps a long address inside its card, written from the left",
  LIMIT,
  async () => {
    await onSaffron("rail-long-address", async (page) => {
      const body = page.locator("[data-part=rail-preview] > span:nth-child(2)");
      await page.locator("[data-part=rail-marks]").focus();
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowDown");
      await shown(page.getByRole("button", { name: goTo("site.confirmed") }));
      const fits = await body.evaluate((line) => {
        const words = line.firstChild;
        if (words === null) throw new Error("The preview has no words");
        words.nodeValue = `https://${"a".repeat(300)}.example`;
        return line.scrollWidth <= line.clientWidth;
      });
      await page.screenshot({ path: join(shots, "rail-long-address.png") });
      // An address reads from the left in both languages, as the site's card writes it.
      assert.deepEqual({ fits, dir: await body.getAttribute("dir") }, { fits: true, dir: "ltr" });
      // The agent's words are in one language or the other, and take their own direction.
      await page.keyboard.press("End");
      await page.keyboard.press("ArrowUp");
      await shown(page.getByRole("button", { name: goTo("cv.title") }));
      assert.equal(await body.getAttribute("dir"), "auto");
    });
  },
);

void test("a screen reader hears the mark the keys move to", LIMIT, async () => {
  await onSaffron("rail-said", async (page) => {
    const said = page.locator("[data-part=rail-said]");
    const lines = () =>
      said.evaluate((region) =>
        [...region.querySelectorAll(":scope > span > span")].map((line) => line.textContent),
      );
    assert.equal(await said.getAttribute("aria-live"), "polite");
    // A name inside the button would be a part of the button's own.
    assert.equal(await said.evaluate((region) => region.closest("button")), null);
    assert.equal(await said.textContent(), "");
    await page.locator("[data-part=rail-marks]").focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await shown(page.getByRole("button", { name: goTo("site.confirmed") }));
    assert.deepEqual(await lines(), [say("site.confirmed"), "jobs.lever.co"]);
    await page.keyboard.press("End");
    await shown(page.getByRole("button", { name: goTo("question.title") }));
    assert.equal((await lines())[0], say("question.title"));
    await page.keyboard.press("Escape");
    await shown(page.locator("[data-part=rail-preview]"), { state: "detached" });
    assert.equal(await said.textContent(), "");
  });
});

/** Makes the feed's pane `height` px tall, and says whether each button of the rail lies in it. */
function shortPane(height: number): boolean[] {
  const pane = document.querySelector("[data-part=feed]")?.parentElement;
  if (pane === null || pane === undefined) throw new Error("The page has no feed");
  pane.style.flex = "none";
  pane.style.height = `${height}px`;
  const box = pane.getBoundingClientRect();
  return [...document.querySelectorAll("[data-part=rail] button")].map((button) => {
    const own = button.getBoundingClientRect();
    return own.top >= box.top && own.bottom <= box.bottom;
  });
}

void test("in a short feed the rail and its steps stay inside it", LIMIT, async () => {
  await onSaffron("rail-short", async (page) => {
    assert.deepEqual(await page.evaluate(shortPane, 60), [true, true, true]);
    await drawn(page);
    // Two strips are left, and the keys still reach every mark.
    assert.equal((await railFacts(page)).entries.length, 2);
    await page.locator("[data-part=rail-marks]").focus();
    await page.keyboard.press("End");
    await shown(page.getByRole("button", { name: goTo("question.title") }));
  });
});

/** Whether the preview is drawn over the find bar where the two meet, or `null` if they do not. */
function previewOverFind(): boolean | null {
  const card = document.querySelector("[data-part=rail-preview]");
  const bar = document.querySelector("[data-part=find]")?.getBoundingClientRect();
  if (!(card instanceof HTMLElement) || bar === undefined) throw new Error("No preview or no bar");
  const box = card.getBoundingClientRect();
  const x = Math.max(box.left, bar.left) + 4;
  const y = Math.max(box.top, bar.top) + 4;
  if (x > Math.min(box.right, bar.right) || y > Math.min(box.bottom, bar.bottom)) return null;
  // The preview lets the pointer through, so for this reading it takes it.
  card.style.pointerEvents = "auto";
  const over = card.contains(document.elementFromPoint(x, y));
  card.style.pointerEvents = "";
  return over;
}

void test("the preview is drawn over the find bar where the two meet", LIMIT, async () => {
  await onSaffron("rail-over-find", async (page) => {
    await openFind(page, say);
    await page.evaluate(shortPane, 160);
    await page.locator("[data-part=rail-marks]").focus();
    await page.keyboard.press("Home");
    await shown(page.locator("[data-part=rail-preview]"));
    assert.equal(await page.evaluate(previewOverFind), true);
    await page.screenshot({ path: join(shots, "rail-over-find.png") });
  });
});

void test("a press dragged along the rail goes to the mark its preview shows", LIMIT, async () => {
  await onSaffron("rail-drag", async (page) => {
    const preview = page.locator("[data-part=rail-preview]");
    const [, second, , fourth] = (await railFacts(page)).at;
    assert.ok(second !== undefined && fourth !== undefined);
    await page.mouse.move(fourth.x, fourth.y);
    await shown(preview);
    assert.match((await preview.textContent()) ?? "", new RegExp(`^${say("cv.title")}`));
    await page.mouse.down();
    await page.mouse.move(second.x, second.y, { steps: 4 });
    await shownWhen(
      page,
      ({ title }) =>
        document.querySelector("[data-part=rail-preview]")?.textContent?.startsWith(String(title)),
      { title: say("site.confirmed") },
    );
    await page.mouse.up();
    await arrived(page, 1, 24);
  });
});

/** Turns a mouse wheel `lines` lines over the rail, and reads the feed's place before and after. */
function turnWheel(lines: number): { before: number; after: number } {
  const feed = document.querySelector("[data-part=feed]");
  const rail = document.querySelector("[data-part=rail]");
  if (feed === null || rail === null) throw new Error("The page has no rail");
  const before = feed.scrollTop;
  rail.dispatchEvent(
    new WheelEvent("wheel", {
      deltaY: lines,
      deltaMode: WheelEvent.DOM_DELTA_LINE,
      bubbles: true,
      cancelable: true,
    }),
  );
  return { before, after: feed.scrollTop };
}

void test(
  "a mouse wheel's notch glides the feed, and moves it at once under reduced motion",
  LIMIT,
  async () => {
    await onSaffron("rail-glide", async (page) => {
      const glide = await page.evaluate(turnWheel, -6);
      assert.ok(glide.before > 300, "the feed is no taller than its view");
      assert.equal(glide.after, glide.before);
      // A line is 16 px.
      await shownWhen(
        page,
        ({ top }) => document.querySelector("[data-part=feed]")?.scrollTop === top,
        { top: glide.before - 96 },
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      const once = await page.evaluate(turnWheel, -6);
      assert.equal(once.after, once.before - 96);
    });
  },
);

void test("a second Escape closes find", LIMIT, async () => {
  await onSaffron("rail-escape-twice", async (page) => {
    const preview = page.locator("[data-part=rail-preview]");
    await openFind(page, say);
    await page.locator("[data-part=rail-marks]").focus();
    await shown(preview);
    await page.keyboard.press("Escape");
    await shown(preview, { state: "detached" });
    await shown(fieldOf(page, say));
    await page.keyboard.press("Escape");
    await closed(page);
  });
});

void test("a press that lands at the feed's end follows the feed again", LIMIT, async () => {
  await onSaffron("rail-press-end", async (page) => {
    const toEnd = page.getByRole("button", { name: say("feed.toEnd") });
    await scrolledTo(page, 0);
    await shown(toEnd);
    await press(page, 4);
    // The last mark's entry cannot come to the top: the feed ends first.
    await shownWhen(page, () => {
      const feed = document.querySelector("[data-part=feed]");
      return feed !== null && feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 1;
    });
    await shown(toEnd, { state: "detached" });
    await page.locator("[data-part=feed] > ol").evaluate((list) => {
      const entry = document.createElement("li");
      entry.textContent = "a line that came later";
      list.append(entry);
    });
    await drawn(page);
    assert.ok((await railFacts(page)).fromEnd <= 1, "the feed did not follow its new entry");
  });
});

void test("in Arabic the status menu opens in line with the feed's column", LIMIT, async () => {
  const app = await startApp(freshFolder("rail-status-ar"), {
    language: "ar",
    appearance: "light",
  });
  try {
    const { page } = app;
    await openScreen(page, "workspace/saffron");
    await shown(page.locator("[data-part=rail]"));
    await page.locator("[data-part=status]").click();
    await shown(page.locator("[data-part=picker]"));
    const starts = await page.evaluate(() => ({
      menu: Math.round(
        document.querySelector("[data-part=picker]")?.getBoundingClientRect().right ?? -1,
      ),
      column: Math.round(
        document.querySelector("[data-part=feed] > ol > li")?.getBoundingClientRect().right ?? -2,
      ),
    }));
    assert.equal(starts.menu, starts.column);
    await page.screenshot({ path: join(shots, "rail-status-menu-ar.png") });
  } finally {
    await app.close();
  }
});

void test("the app was never in front", () => {
  neverInFront();
});
