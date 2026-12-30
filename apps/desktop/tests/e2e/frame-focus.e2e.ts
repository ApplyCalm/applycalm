// Where the keyboard goes as the window's width swaps the docked sidebar for the one over the
// panes: it stays on what shows, and a resize gives nothing back that was lost before it.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts frame-focus
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { dock, hidden } from "./frame-steps.ts";

const neverInFront = watchFront();
const NARROW = { width: 1100, height: 700 };
const WIDE = { width: 1280, height: 800 };
const button = (page: Page) => page.locator("[data-part=sidebar-button]");

/** An application that waits for the person, so its row and the count over it lead to one page. */
async function seed(folder: string): Promise<void> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const adding = addApplication({
    company: "Orchard Lane",
    roleTitle: "Garden Planner",
    location: null,
    sourceUrl: "http://127.0.0.1:1/garden-planner",
    status: "ready",
  });
  await Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

/** Runs `steps` in a new app in a wide window, with one application and the sidebar shown. */
async function inWideApp(name: string, steps: (page: Page) => Promise<void>): Promise<void> {
  const folder = freshFolder(name);
  await seed(folder);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    await shown(dock(app.page));
    await setPageSize(app.page, WIDE);
    await steps(app.page);
  } finally {
    await app.close();
  }
}

const onButton = (page: Page) =>
  shownWhen(page, () => document.activeElement?.getAttribute("data-part") === "sidebar-button");
/** Waits until the link at `at` of the docked sidebar's links has the keyboard. */
const onLink = (page: Page, at: number) =>
  shownWhen(
    page,
    ({ nth }) =>
      document.activeElement ===
      document.querySelectorAll("[data-part=sidebar-dock] a").item(Number(nth)),
    { nth: at },
  );
const inDock = (page: Page) =>
  shownWhen(page, () => document.activeElement?.closest("[data-part=sidebar-dock]") !== null);

/** Waits until the page was drawn again, by when a focus that moves with the width has moved. */
const twoFrames = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
async function onNothing(page: Page): Promise<void> {
  await twoFrames(page);
  assert.ok(await page.evaluate(() => document.activeElement === document.body));
}

/** Shows the sidebar over the panes of a narrow window. */
async function showOver(page: Page): Promise<void> {
  await setPageSize(page, NARROW);
  await button(page).click();
  await shown(page.locator("[data-overlay]"));
}

/** Of the links over the panes, the place of the last one whose address an earlier one has too. */
const repeatedLink = (page: Page) =>
  page.evaluate(() => {
    const links = [...document.querySelectorAll("[data-overlay] a")];
    const to = links.map((link) => link.getAttribute("href") ?? "");
    return to.findLastIndex(
      (href, at) => to.indexOf(href) < at && links[at]?.checkVisibility() === true,
    );
  });

void test("a window that narrows or widens keeps the keyboard on what shows", LIMIT, () =>
  inWideApp("frame-focus-kept", async (page) => {
    await dock(page).locator("a").last().focus();
    await setPageSize(page, NARROW);
    await onButton(page);
    await setPageSize(page, WIDE);
    await inDock(page);
    await showOver(page);
    await shown(page.locator("[data-overlay] [data-sign=count]"));
    const at = await repeatedLink(page);
    assert.ok(at > 0, "No two links of the sidebar lead to one page");
    await page.locator("[data-overlay] a").nth(at).focus();
    await setPageSize(page, WIDE);
    await onLink(page, at);
    await page.keyboard.press("ControlOrMeta+b");
    await hidden(page);
    await showOver(page);
    await setPageSize(page, WIDE);
    await onButton(page);
  }),
);

void test("a resize there and back keeps the keyboard while no event tells of it", LIMIT, () =>
  inWideApp("frame-focus-away", async (page) => {
    await dock(page).locator("a").last().focus();
    // As while another window is in front: the focus moves, and the page hears nothing.
    await page.evaluate(() => {
      for (const type of ["focusin", "focusout"])
        addEventListener(type, (event) => event.stopImmediatePropagation(), true);
    });
    await setPageSize(page, NARROW);
    await onButton(page);
    await setPageSize(page, WIDE);
    await inDock(page);
    const field = page.getByRole("textbox").first();
    await field.focus();
    await setPageSize(page, NARROW);
    await twoFrames(page);
    assert.ok(await field.evaluate((node) => node === document.activeElement));
  }),
);

void test("a window that narrows leaves the keyboard where the person moved it", LIMIT, () =>
  inWideApp("frame-focus-moved", async (page) => {
    const field = page.getByRole("textbox").first();
    await dock(page).locator("a").first().focus();
    await field.focus();
    await setPageSize(page, NARROW);
    await shown(button(page));
    await twoFrames(page);
    assert.ok(await field.evaluate((node) => node === document.activeElement));
    await setPageSize(page, WIDE);
    await shown(dock(page));
    // A click on nothing takes the keyboard from the sidebar for good.
    await dock(page).locator("a").first().focus();
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await setPageSize(page, NARROW);
    await shown(button(page));
    await onNothing(page);
  }),
);

void test("a resize gives no focus back that was lost before it", LIMIT, () =>
  inWideApp("frame-focus-lost", async (page) => {
    await showOver(page);
    await page.keyboard.press("Escape");
    await shownWhen(page, () => document.querySelector("[data-overlay]") === null);
    await setPageSize(page, WIDE);
    await shown(dock(page));
    await onNothing(page);
    await dock(page).locator("a").first().focus();
    await page.keyboard.press("ControlOrMeta+b");
    await hidden(page);
    await onButton(page);
    await page.keyboard.press("Enter");
    await shown(dock(page));
    await setPageSize(page, NARROW);
    // The button shows before the frame knows its width, and says so once it does.
    await shown(button(page).and(page.locator("[aria-expanded=false]")));
    await setPageSize(page, WIDE);
    await shown(dock(page));
    await onNothing(page);
  }),
);

void test("the app never came to the front while the tests ran", neverInFront);
