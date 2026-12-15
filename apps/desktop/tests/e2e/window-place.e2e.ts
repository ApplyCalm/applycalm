// The window's place through the real app, as T3 Code's DesktopWindow keeps it: the app opens
// where it last closed, at the usual size when that place lies off every display, and its page is
// never smaller than DESIGN.md's smallest, 960 by 640. The test window is never shown.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, startApp, STEP_MS, watchFront } from "./app.ts";
import { shownWhen } from "./shown.ts";

const neverInFront = watchFront();
const SETTINGS = { language: "en", appearance: "light" } as const;
// Both places fit a 1280 by 800 screen, below its menu bar.
const PLACE = { x: 32, y: 48, width: 1000, height: 700, maximized: false };
const MOVED = { x: 80, y: 56, width: 1040, height: 690, maximized: false };

const placeFile = (userData: string) => join(userData, "window.json");
const kept = (userData: string): unknown => JSON.parse(readFileSync(placeFile(userData), "utf8"));
const seed = (userData: string, text: string) => writeFileSync(placeFile(userData), text);

/** The window's frame on the screen and its page's size, as the page reads them. */
const frameOf = (page: Page) =>
  page.evaluate(() => ({ x: screenX, y: screenY, width: outerWidth, height: outerHeight }));
const pageOf = (page: Page) => page.evaluate(() => ({ width: innerWidth, height: innerHeight }));

/** Moves and resizes the window to `MOVED` from its page, as Electron lets a page do. */
async function moveWindow(page: Page): Promise<void> {
  await page.evaluate(({ x, y, width, height }) => {
    moveTo(x, y);
    resizeTo(width, height);
  }, MOVED);
  await shownWhen(page, ({ width }) => outerWidth === width, { width: MOVED.width });
}

/** Reads the kept place, a frame of the page apart, until it is `place`. */
async function untilKept(page: Page, userData: string, place: object): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const read = async (): Promise<void> => {
    if (existsSync(placeFile(userData)) && isDeepStrictEqual(kept(userData), place)) return;
    if (Date.now() > deadline) throw new Error("The window's place was not kept in time");
    await page.evaluate(async () => new Promise(requestAnimationFrame));
    await read();
  };
  await read();
}

/** What `read` finds in the app on `userData`, once the app has quit. */
async function readThenQuit<T>(userData: string, read: (page: Page) => Promise<T>): Promise<T> {
  const app = await startApp(userData, SETTINGS);
  try {
    return await read(app.page);
  } finally {
    await app.close();
  }
}

void test(
  "the window opens where it last closed, and keeps that place when the app quits",
  LIMIT,
  async () => {
    const userData = freshFolder("window-place-kept");
    seed(userData, JSON.stringify(PLACE));
    const opened = await readThenQuit(userData, frameOf);
    assert.deepEqual(opened, { x: 32, y: 48, width: 1000, height: 700 });
    assert.deepEqual(kept(userData), PLACE);
  },
);

void test(
  "a first run opens at the usual size and keeps it when the app quits",
  LIMIT,
  async () => {
    const userData = freshFolder("window-place-first");
    const opened = await readThenQuit(userData, frameOf);
    assert.deepEqual({ width: opened.width, height: opened.height }, { width: 1280, height: 800 });
    assert.deepEqual(kept(userData), { ...opened, maximized: false });
  },
);

void test(
  "a place the app cannot read opens the usual size, and the quit writes a good one",
  LIMIT,
  async () => {
    const userData = freshFolder("window-place-damaged");
    seed(userData, "{");
    const opened = await readThenQuit(userData, frameOf);
    assert.deepEqual({ width: opened.width, height: opened.height }, { width: 1280, height: 800 });
    assert.deepEqual(kept(userData), { ...opened, maximized: false });
  },
);

void test(
  "a place off every display opens the usual size, and stays kept for its display",
  LIMIT,
  async () => {
    const userData = freshFolder("window-place-away");
    const away = { ...PLACE, x: -30_000, y: -30_000 };
    seed(userData, JSON.stringify(away));
    const opened = await readThenQuit(userData, frameOf);
    assert.deepEqual({ width: opened.width, height: opened.height }, { width: 1280, height: 800 });
    assert.deepEqual(kept(userData), away);
  },
);

void test("a window kept at 960 by 640 grows until its page is 960 by 640", LIMIT, async () => {
  const userData = freshFolder("window-place-small");
  seed(userData, JSON.stringify({ ...PLACE, width: 960, height: 640 }));
  assert.deepEqual(await readThenQuit(userData, pageOf), { width: 960, height: 640 });
});

void test(
  "a window moved as the app runs keeps its new place before the app quits",
  LIMIT,
  async () => {
    const userData = freshFolder("window-place-moved");
    // A first run centres the window on the screen of the focused window, which may be the
    // owner's other screen, where a page cannot move it to MOVED; a kept place opens on this one.
    seed(userData, JSON.stringify(PLACE));
    const app = await startApp(userData, SETTINGS);
    try {
      await moveWindow(app.page);
      await untilKept(app.page, userData, MOVED);
    } finally {
      await app.close();
    }
    assert.deepEqual(kept(userData), MOVED);
  },
);

void test("a window moved just before the app quits keeps that place", LIMIT, async () => {
  const userData = freshFolder("window-place-last");
  seed(userData, JSON.stringify(PLACE));
  await readThenQuit(userData, moveWindow);
  assert.deepEqual(kept(userData), MOVED);
});

void test(
  "a window kept maximized stays maximized when it moves and quits before it shows",
  LIMIT,
  async () => {
    const userData = freshFolder("window-place-unshown");
    seed(userData, JSON.stringify({ ...PLACE, maximized: true }));
    await readThenQuit(userData, moveWindow);
    assert.deepEqual(kept(userData), { ...MOVED, maximized: true });
  },
);

void test("a window moved and then closed keeps that place as the app exits", LIMIT, async () => {
  const userData = freshFolder("window-place-closed");
  seed(userData, JSON.stringify(PLACE));
  const app = await startApp(userData, SETTINGS);
  try {
    await moveWindow(app.page);
    await app.page.evaluate(() => {
      setTimeout(() => {
        window.close();
      }, 0);
    });
    await app.quits();
  } finally {
    await app.close();
  }
  assert.deepEqual(kept(userData), MOVED);
});

void test("a window cannot be made smaller than a page of 960 by 640", LIMIT, async () => {
  const userData = freshFolder("window-place-shrunk");
  const page = await readThenQuit(userData, async (shown) => {
    await shown.evaluate(() => resizeTo(500, 300));
    await shownWhen(shown, () => outerWidth < 1280);
    return pageOf(shown);
  });
  assert.deepEqual(page, { width: 960, height: 640 });
});

void test("the app never came to the front while the tests ran", neverInFront);
