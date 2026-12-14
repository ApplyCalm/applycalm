// The frame's panes as T3 Code's are (docs/t3/sidebar-navigation.md, browser-panels.md), through the
// real app in English and Arabic: the sidebar's edge drags its width, a double-click sets it back,
// a drag past its minimum hides it, and the restore handle, its buttons and mod+B bring it back.
// The agent pane's edge drags its width while the tab stands down under a picture of its page, and
// a restart finds every width and the hidden sidebar as they were left.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts frame-layout
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  agent,
  agentEdge,
  boxOf,
  dock,
  drag,
  edge,
  hidden,
  middle,
  out,
  restore,
  wide,
  widthOf,
} from "./frame-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const TITLE = "Job Application for Support Engineer at Orchard Lane";
const pageArea = (page: Page) => page.locator("[data-part=browser] [data-part=page]");
// Pictures of each new state, for the designer's read (rule 30).
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "frame-layout",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const picture = (page: Page, name: string) => page.screenshot({ path: join(shots, `${name}.png`) });

const start = (name: string, language: Language, folder = freshFolder(name)) =>
  startApp(folder, { language, appearance: "light" });

/** The sidebar's edge drags, resets, and hides past its minimum; its buttons bring it back. */
async function sidebarEdge(app: RunningApp, language: Language, say: Say): Promise<void> {
  const { page } = app;
  await shown(dock(page));
  assert.equal(await widthOf(dock(page)), 248);
  const header = agent(page).locator("header").first();
  const headerHeight = (await boxOf(header)).h;
  await drag(page, await middle(edge(page)), out(language, 100));
  await wide(page, "sidebar-dock", 348);
  await picture(page, `${language}-sidebar-348`);
  await shown(edge(page));
  await page.mouse.dblclick((await middle(edge(page))).x, (await middle(edge(page))).y);
  await wide(page, "sidebar-dock", 248);
  // Let go under a quarter of the minimum, and the sidebar hides, keeping the width it had.
  await drag(page, await middle(edge(page)), out(language, -220));
  await hidden(page);
  await picture(page, `${language}-hidden`);
  const button = page.locator("[data-part=sidebar-button]");
  await shown(button);
  // The button that shows the sidebar takes the place it left, and moves nothing under it.
  assert.equal((await boxOf(header)).h, headerHeight);
  assert.equal(await button.getAttribute("aria-label"), say("frame.showSidebar"));
  await button.click();
  await wide(page, "sidebar-dock", 248);
  await shown(page.getByRole("button", { name: say("frame.hideSidebar") }));
  await page.getByRole("button", { name: say("frame.hideSidebar") }).click();
  await hidden(page);
  await shown(button);
}

/** At the window's start edge, a handle fades in: a click shows the sidebar, a drag sizes it. */
async function restoreHandle(app: RunningApp, language: Language): Promise<void> {
  const { page } = app;
  const viewport = await page.evaluate(() => innerWidth);
  const startX = language === "ar" ? viewport - 12 : 12;
  await page.mouse.move(startX, 400);
  await shownWhen(page, () => {
    const handle = document.querySelector("[data-part=sidebar-restore] button");
    return handle !== null && getComputedStyle(handle).opacity === "1";
  });
  // The handle and its line keep clear of the pane's words beside it, so a press on them is theirs.
  const gap = await page.evaluate(() => {
    const handle = document.querySelector("[data-part=sidebar-restore] button");
    const words = document.querySelector("#add-job");
    if (handle === null || words === null) return undefined;
    const line = Number.parseFloat(getComputedStyle(handle, "::before").width);
    const box = handle.getBoundingClientRect();
    const text = words.getBoundingClientRect();
    return getComputedStyle(handle).direction === "rtl"
      ? { line: box.right - line - text.right, box: box.left - text.right }
      : { line: text.left - (box.left + line), box: text.left - box.right };
  });
  assert.ok(gap !== undefined, "The handle or the words are not on the page");
  assert.ok(gap.line >= 4, `The handle's line is ${String(gap.line)} px from the words`);
  assert.ok(gap.box >= 0, `The handle reaches ${String(-gap.box)} px over the words`);
  await picture(page, `${language}-restore-near`);
  await restore(page).locator("button").click();
  await wide(page, "sidebar-dock", 248);
  await page.keyboard.press("ControlOrMeta+b");
  await hidden(page);
  await drag(page, await middle(restore(page).locator("button")), out(language, 300));
  await wide(page, "sidebar-dock", 300);
  await page.keyboard.press("ControlOrMeta+b");
  await hidden(page);
  await page.keyboard.press("ControlOrMeta+b");
  await wide(page, "sidebar-dock", 300);
  await shown(edge(page));
}

for (const language of ["en", "ar"] as const) {
  void test(`the sidebar drags, hides and comes back, in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await start(`frame-sidebar-${language}`, language);
    try {
      await sidebarEdge(app, language, say);
      await restoreHandle(app, language);
    } finally {
      await app.close();
    }
  });
}

/** Types the local form's address in the tab's field, and waits until its page has opened. */
async function openForm(app: RunningApp, say: Say): Promise<void> {
  const address = app.page.getByRole("textbox", { name: say("browser.address") });
  await address.fill(forms.pageUrl("greenhouse"));
  await address.press("Enter");
  await shown(app.page.getByRole("button", { name: TITLE }));
}

/** The tab's own page, as the DevTools connection sees it. */
function tabPage(app: RunningApp): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const tab = pages?.find((page) => page.url() === forms.pageUrl("greenhouse"));
  if (tab === undefined) throw new Error("No page of the app shows the tab");
  return tab;
}

/** Waits until the tab lies over the page area at its size. */
async function tabFits(app: RunningApp): Promise<void> {
  const area = await boxOf(pageArea(app.page));
  const size = { width: Math.round(area.w), height: Math.round(area.h) };
  await shownWhen(
    tabPage(app),
    ({ width, height }) => innerWidth === width && innerHeight === height,
    size,
    { timeout: STEP_MS },
  );
}

/** The agent pane's edge drags its width, and the tab stands down under its picture meanwhile. */
async function agentDrag(app: RunningApp, language: Language): Promise<void> {
  const { page } = app;
  await openForm(app, messagesOf(language));
  await tabFits(app);
  assert.equal(await widthOf(agent(page)), 400);
  // T3 Code's right panel handle: 4 px inside the pane's edge, 8 for a touch pointer.
  assert.equal(await widthOf(agentEdge(page)), 4);
  const from = await middle(agentEdge(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + out(language, 40), from.y, { steps: 4 });
  await shown(page.locator("[data-part=still]"));
  await picture(page, `${language}-dragging`);
  await page.mouse.move(from.x + out(language, 80), from.y, { steps: 4 });
  await page.mouse.up();
  await wide(page, "agent", 480);
  await shown(page.locator("[data-part=still]"), { state: "detached" });
  await tabFits(app);
  // The pane keeps its bounds: 520 at most, whatever the drag asks.
  await drag(page, await middle(agentEdge(page)), out(language, 200));
  await wide(page, "agent", 520);
  await picture(page, `${language}-agent-520`);
  await tabFits(app);
}

/** Presses on the agent pane's edge and drags it `by`, until the tab stands down under its picture. */
async function holdAgentEdge(page: Page, by: number): Promise<{ x: number; y: number }> {
  const from = await middle(agentEdge(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by, from.y, { steps: 4 });
  await shown(page.locator("[data-part=still]"));
  return { x: from.x + by, y: from.y };
}

/**
 * A drag the window's blur ends puts the width back, and the tab comes back from under its picture.
 * One whose release the page never heard, as over the page's native view, ends where the pointer
 * came back to the page with no button down.
 */
async function dragEndsUnreleased(app: RunningApp, language: Language): Promise<void> {
  const { page } = app;
  await holdAgentEdge(page, out(language, -60));
  await page.evaluate(() => dispatchEvent(new Event("blur")));
  await page.mouse.up();
  await shown(page.locator("[data-part=still]"), { state: "detached" });
  assert.equal(await widthOf(agent(page)), 520);
  await tabFits(app);
  await page.evaluate(() => {
    addEventListener(
      "pointerdown",
      (event: PointerEvent) => {
        document.body.dataset["pointer"] = String(event.pointerId);
      },
      { once: true, capture: true },
    );
  });
  const back = await holdAgentEdge(page, out(language, -40));
  await page.evaluate((x) => {
    const pointerId = Number(document.body.dataset["pointer"]);
    delete document.body.dataset["pointer"];
    const handle = document.querySelector("[data-part=agent-edge]");
    handle?.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerId, buttons: 0, clientX: x }),
    );
  }, back.x);
  // Ended by that move alone: the tab is back before the hand lets go.
  await shown(page.locator("[data-part=still]"), { state: "detached" });
  await wide(page, "agent", 480);
  await page.mouse.up();
  await tabFits(app);
}

/** Presses on `handle`, drags it `by`, and sees the tab stand down under its picture meanwhile. */
async function dragOverStill(app: RunningApp, handle: Locator, by: number): Promise<void> {
  const { page } = app;
  const from = await middle(handle);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by, from.y, { steps: 4 });
  await shown(page.locator("[data-part=still]"));
  await page.mouse.up();
  await shown(page.locator("[data-part=still]"), { state: "detached" });
  await tabFits(app);
}

/**
 * The sidebar's handles stand the tab down too: a drag from either can cross the page, whose
 * native view would keep the pointer from the app.
 */
async function sidebarDragsOverStill(app: RunningApp, language: Language): Promise<void> {
  const { page } = app;
  await dragOverStill(app, edge(page), out(language, 40));
  await wide(page, "sidebar-dock", 288);
  await page.keyboard.press("ControlOrMeta+b");
  await hidden(page);
  await dragOverStill(app, restore(page).locator("button"), out(language, 260));
  await wide(page, "sidebar-dock", 260);
}

for (const language of ["en", "ar"] as const) {
  void test(`the agent pane drags and the tab follows, in ${language}`, LIMIT, async () => {
    const app = await start(`frame-agent-${language}`, language);
    try {
      await agentDrag(app, language);
      await dragEndsUnreleased(app, language);
      await sidebarDragsOverStill(app, language);
    } finally {
      await app.close();
    }
  });
}

void test(
  "a restart finds the panes' widths and the hidden sidebar as they were",
  LIMIT,
  async () => {
    const folder = freshFolder("frame-kept");
    const first = await start("frame-kept", "en", folder);
    try {
      await shown(dock(first.page));
      await drag(first.page, await middle(edge(first.page)), 52);
      await wide(first.page, "sidebar-dock", 300);
      await drag(first.page, await middle(agentEdge(first.page)), 60);
      await wide(first.page, "agent", 460);
    } finally {
      await first.close();
    }
    const second = await start("frame-kept", "en", folder);
    try {
      await wide(second.page, "sidebar-dock", 300);
      await wide(second.page, "agent", 460);
      await second.page.keyboard.press("ControlOrMeta+b");
      await hidden(second.page);
    } finally {
      await second.close();
    }
    const third = await start("frame-kept", "en", folder);
    try {
      await hidden(third.page);
      await third.page.keyboard.press("ControlOrMeta+b");
      await wide(third.page, "sidebar-dock", 300);
    } finally {
      await third.close();
    }
  },
);

void test("the frame's drags never brought the app to the front", () => {
  neverInFront();
});
