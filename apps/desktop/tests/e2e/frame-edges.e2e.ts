// The frame's panes at their edges, each case a council found (frame-layout, round 1): the restore
// handle answers the mouse alone, as T3 Code's does, and lies under Settings; the header's button
// follows the window across the wide breakpoint; a press the page cannot hold starts no drag; and
// mod+B in the middle of the agent pane's drag leaves the browser its room.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts frame-edges
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import {
  agent,
  agentEdge,
  dock,
  drag,
  edge,
  hidden,
  middle,
  restore,
  stillHidden,
  wide,
  widthOf,
} from "./frame-steps.ts";
import { SCREENS } from "./measured-screens.ts";

const neverInFront = watchFront();

/** Runs `steps` in a new app in English, with the sidebar shown as it starts. */
async function inApp(name: string, steps: (app: RunningApp) => Promise<void>): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await shown(dock(app.page));
    await steps(app);
  } finally {
    await app.close();
  }
}

/** Hides the sidebar with mod+B and waits until it is gone. */
async function hide(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+b");
  await hidden(page);
}

/** Drags as a pen does, through the page's DevTools connection, which Playwright's mouse cannot. */
async function penDrag(page: Page, from: { x: number; y: number }, by: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const at = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number) =>
    session.send("Input.dispatchMouseEvent", {
      type,
      x,
      y: from.y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      pointerType: "pen",
    });
  await at("mousePressed", from.x);
  for (const step of [1, 2, 3, 4, 5, 6, 7, 8]) await at("mouseMoved", from.x + (by * step) / 8);
  await at("mouseReleased", from.x + by);
  await session.detach();
}

void test(
  "the hidden sidebar's restore handle shows nothing for a click with no pointer near it or a pen's drag, and lies under Settings",
  LIMIT,
  () =>
    inApp("frame-edges-restore", async ({ page }) => {
      await hide(page);
      await page.evaluate(() => {
        const handle = document.querySelector("[data-part=sidebar-restore] button");
        handle?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      });
      assert.equal(await stillHidden(page), true);
      const at = await middle(restore(page).locator("button"));
      await penDrag(page, at, 300);
      assert.equal(await stillHidden(page), true);
      await page.evaluate(() => {
        location.hash = "settings/general";
      });
      await shown(page.locator("[data-page-window]"));
      const handleOnTop = await page.evaluate(({ x, y }) => {
        const found = document.elementFromPoint(x, y);
        return found !== null && found.closest("[data-part=sidebar-restore]") !== null;
      }, at);
      assert.equal(handleOnTop, false);
    }),
);

void test("a sidebar dragged shut gives the focus to the button that brings it back", LIMIT, () =>
  inApp("frame-edges-focus", async ({ page }) => {
    await dock(page).locator("a").first().focus();
    await drag(page, await middle(edge(page)), -220);
    await hidden(page);
    await shownWhen(
      page,
      () => document.activeElement?.getAttribute("data-part") === "sidebar-button",
    );
  }),
);

void test(
  "the header's button says the sidebar is hidden in a narrow window, and stays once widened",
  LIMIT,
  () =>
    inApp("frame-edges-widened", async ({ page }) => {
      const button = page.locator("[data-part=sidebar-button]");
      await setPageSize(page, { width: 960, height: 640 });
      await shown(button);
      // A narrow window shows the sidebar only over the panes, whatever the wide one keeps.
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      await setPageSize(page, { width: 1280, height: 800 });
      await shown(dock(page));
      await hide(page);
      await setPageSize(page, { width: 960, height: 640 });
      await button.click();
      await shown(page.locator("[data-overlay]"));
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      // Widened, the sidebar over the panes goes, and the button that brings the hidden one back stays.
      await setPageSize(page, { width: 1280, height: 800 });
      await shown(button);
      assert.equal(await button.getAttribute("aria-expanded"), "false");
    }),
);

void test("a press the page cannot hold, as a script's, starts no drag", LIMIT, () =>
  inApp("frame-edges-capture", async ({ page }) => {
    const heard = await page.evaluate(async () => {
      const errors: string[] = [];
      const listen = (event: ErrorEvent) => errors.push(event.message);
      addEventListener("error", listen);
      const handle = document.querySelector("[data-part=agent-edge]");
      const pane = document.querySelector("[data-part=agent]");
      if (handle === null || pane === null) throw new Error("The agent's pane has no edge");
      const before = pane.getBoundingClientRect().width;
      const { x } = handle.getBoundingClientRect();
      // No pointer 99 is down, so the handle cannot take it.
      const sends = (type: string, clientX: number) =>
        handle.dispatchEvent(
          new PointerEvent(type, { bubbles: true, buttons: 1, pointerId: 99, clientX }),
        );
      sends("pointerdown", x);
      sends("pointermove", x + 40);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      removeEventListener("error", listen);
      return { errors, moved: pane.getBoundingClientRect().width - before };
    });
    assert.deepEqual(heard, { errors: [], moved: 0 });
  }),
);

void test(
  "a sidebar dragged as the window narrows keeps to the narrower window's limit",
  LIMIT,
  () =>
    inApp("frame-edges-sidebar-bound", async ({ page }) => {
      const from = await middle(edge(page));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      // 248 and 180 more, within the 440 a window of 1280 leaves the sidebar.
      await page.mouse.move(from.x + 180, from.y, { steps: 4 });
      await wide(page, "sidebar-dock", 428);
      // A window of 1220 leaves it 380, beside an agent pane of 360 and a browser of 480.
      await setPageSize(page, { width: 1220, height: await page.evaluate(() => innerHeight) });
      await wide(page, "sidebar-dock", 380);
      await page.mouse.move(from.x + 300, from.y, { steps: 4 });
      await page.mouse.up();
      await shownWhen(page, () => localStorage.getItem("applycalm.sidebar.width") === "380");
    }),
);

/** Whether the sidebar shows this wide and the browser keeps its 480 beside the agent pane. */
const roomBeside = (page: Page, sidebar: number) =>
  shownWhen(
    page,
    ({ want }) => {
      const dockBox = document.querySelector("[data-part=sidebar-dock]")?.getBoundingClientRect();
      const browserBox = document.querySelector("[data-part=browser]")?.getBoundingClientRect();
      return Math.round(dockBox?.width ?? 0) === want && (browserBox?.width ?? 0) >= 480;
    },
    { want: sidebar },
  );

void test("mod+B in the middle of the agent pane's drag leaves the browser its room", LIMIT, () =>
  inApp("frame-edges-agent-bound", async ({ page }) => {
    // A sidebar of 400 leaves the agent pane 400 at most, beside a browser of 480.
    await drag(page, await middle(edge(page)), 152);
    await wide(page, "sidebar-dock", 400);
    await hide(page);
    await wide(page, "agent", 400);
    const from = await middle(agentEdge(page));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 120, from.y, { steps: 4 });
    await page.keyboard.press("ControlOrMeta+b");
    // The pane gives the browser its room as the sidebar shows, before the pointer moves again.
    await roomBeside(page, 400);
    await page.mouse.move(from.x + 160, from.y, { steps: 4 });
    await page.mouse.up();
    await wide(page, "sidebar-dock", 400);
    assert.equal(await widthOf(agent(page)), 400);
    assert.ok((await widthOf(page.locator("[data-part=browser]"))) >= 480);
  }),
);

/** How far the window itself scrolls, which moves the frame and shows a bar beside it. */
const windowScrolls = (page: Page) =>
  page.evaluate(() => {
    const { scrollHeight, clientHeight } = document.documentElement;
    return scrollHeight - clientHeight;
  });

// A label for a screen reader was placed by the window when nothing it scrolls with was, so a long
// page made the window scroll. In Arabic the bar then pushed the whole frame 6 px from its edge.
void test("no page makes the window itself scroll", LIMIT, async () => {
  const app = await startApp(freshFolder("frame-edges-window"), {
    language: "ar",
    appearance: "light",
  });
  try {
    await setPageSize(app.page, { width: 960, height: 640 });
    const scrolls: string[] = [];
    for (const screen of SCREENS) {
      await openScreen(app.page, screen);
      const by = await windowScrolls(app.page);
      if (by > 0) scrolls.push(`${screen}: ${by} px`);
    }
    assert.deepEqual(scrolls, []);
  } finally {
    await app.close();
  }
});

void test("the frame's edges never brought the app to the front", neverInFront);
