import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  normalOnWindowDisplay,
  openingBounds,
  readPlace,
  SMALLEST,
  USUAL,
  writePlace,
} from "../../src/main/window-place.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-window-"));
after(() => rmSync(folder, { recursive: true, force: true }));

const WIDE = { x: 0, y: 0, width: 1920, height: 1080 };
const BESIDE = { x: 1920, y: 0, width: 1440, height: 900 };
const PLACE = { x: 64, y: 96, width: 1100, height: 720, maximized: false };

void test("the page's smallest size is DESIGN.md's 960 by 640", () => {
  assert.deepEqual(SMALLEST, { width: 960, height: 640 });
});

void test("a window that fits a display opens where it was", () => {
  assert.deepEqual(openingBounds(PLACE, [WIDE]), { x: 64, y: 96, width: 1100, height: 720 });
  assert.deepEqual(openingBounds({ ...PLACE, x: 2000 }, [WIDE, BESIDE]), {
    x: 2000,
    y: 96,
    width: 1100,
    height: 720,
  });
});

void test("a window one pixel past a display's edge still opens there, as a snapped one reads", () => {
  const snapped = { x: -1, y: 0, width: 1921, height: 1080, maximized: false };
  assert.deepEqual(openingBounds(snapped, [WIDE]), { x: -1, y: 0, width: 1921, height: 1080 });
});

void test("a window with no place, or off every display, opens at the usual size", () => {
  assert.equal(openingBounds(undefined, [WIDE]), USUAL);
  assert.equal(openingBounds({ ...PLACE, x: 1900 }, [WIDE]), USUAL);
  assert.equal(openingBounds(PLACE, []), USUAL);
});

void test("a maximized window's normal place moves onto the display the window is on", () => {
  const normal = { x: 100, y: 50, width: 1100, height: 720 };
  assert.deepEqual(normalOnWindowDisplay(normal, BESIDE, [WIDE, BESIDE]), {
    x: 2020,
    y: 50,
    width: 1100,
    height: 720,
  });
  assert.deepEqual(normalOnWindowDisplay(normal, WIDE, [WIDE, BESIDE]), normal);
  const tall = { x: 0, y: 0, width: 1800, height: 1000 };
  assert.deepEqual(normalOnWindowDisplay(tall, BESIDE, [WIDE, BESIDE]), {
    x: 1920,
    y: 0,
    width: 1440,
    height: 900,
  });
});

void test("a place is written for the person alone and read back", async () => {
  const file = join(folder, "kept.json");
  await writePlace(file, { ...PLACE, maximized: true });
  assert.deepEqual(await readPlace(file), { ...PLACE, maximized: true });
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { ...PLACE, maximized: true });
});

void test("a missing, damaged or too small place reads as none", async () => {
  assert.equal(await readPlace(join(folder, "missing.json")), undefined);
  const file = join(folder, "bad.json");
  for (const text of ["{", "[]", JSON.stringify({ ...PLACE, width: 959 })]) {
    writeFileSync(file, text);
    assert.equal(await readPlace(file), undefined, text);
  }
  writeFileSync(file, JSON.stringify({ ...PLACE, height: 639.5 }));
  assert.equal(await readPlace(file), undefined);
});
