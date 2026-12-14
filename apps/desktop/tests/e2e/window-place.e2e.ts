// The window's place through the real app, as T3 Code's DesktopWindow keeps it: the app opens
// where it last closed, at the usual size when that place lies off every display, and its page is
// never smaller than DESIGN.md's smallest, 960 by 640. The test window is never shown.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const SETTINGS = { language: "en", appearance: "light" } as const;
const PLACE = { x: 64, y: 96, width: 1100, height: 720, maximized: false };

const placeFile = (userData: string) => join(userData, "window.json");
const kept = (userData: string): unknown => JSON.parse(readFileSync(placeFile(userData), "utf8"));
const seed = (userData: string, text: string) => writeFileSync(placeFile(userData), text);

/** The window's frame on the screen and its page's size, as the page reads them. */
const frameOf = (page: Page) =>
  page.evaluate(() => ({ x: screenX, y: screenY, width: outerWidth, height: outerHeight }));
const pageOf = (page: Page) => page.evaluate(() => ({ width: innerWidth, height: innerHeight }));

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
    assert.deepEqual(opened, { x: 64, y: 96, width: 1100, height: 720 });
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

void test("the app never came to the front while the tests ran", neverInFront);
