import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  normalOnWindowDisplay,
  opening,
  openingFrom,
  readPlace,
  USUAL,
  placeSaver,
  writePlace,
} from "../../src/main/window-place.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-window-"));
after(() => rmSync(folder, { recursive: true, force: true }));

const WIDE = { x: 0, y: 0, width: 1920, height: 1080 };
const BESIDE = { x: 1920, y: 0, width: 1440, height: 900 };
const PLACE = { x: 64, y: 96, width: 1100, height: 720, maximized: false };

void test("a window that fits a display opens where it was, maximized if it was", () => {
  assert.deepEqual(opening(PLACE, [WIDE]), {
    bounds: { x: 64, y: 96, width: 1100, height: 720 },
    maximized: false,
    keeping: true,
  });
  assert.deepEqual(opening({ ...PLACE, x: 2000, maximized: true }, [WIDE, BESIDE]), {
    bounds: { x: 2000, y: 96, width: 1100, height: 720 },
    maximized: true,
    keeping: true,
  });
});

void test("a window one pixel past a display's edge still opens there, as a snapped one reads", () => {
  const snapped = { x: -1, y: 0, width: 1921, height: 1080, maximized: false };
  assert.deepEqual(opening(snapped, [WIDE]).bounds, { x: -1, y: 0, width: 1921, height: 1080 });
});

void test("a window with no place, or off every display, opens at the usual size", () => {
  assert.deepEqual(opening(undefined, [WIDE]), { bounds: USUAL, maximized: false, keeping: true });
  const away = { bounds: USUAL, maximized: false, keeping: false };
  assert.deepEqual(opening({ ...PLACE, x: 1900 }, [WIDE]), away);
  assert.deepEqual(opening(PLACE, []), away);
});

void test("a maximized window off every display opens maximized, as T3 Code's does", () => {
  assert.deepEqual(opening({ ...PLACE, x: 1900, maximized: true }, [WIDE]), {
    bounds: USUAL,
    maximized: true,
    keeping: false,
  });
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
  writePlace(file, { ...PLACE, maximized: true });
  assert.deepEqual(await readPlace(file), { ...PLACE, maximized: true });
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { ...PLACE, maximized: true });
});

void test("an unreadable place opens at the usual size and reports the error", async () => {
  const errors: unknown[] = [];
  // A folder in place of the file can be neither read nor written over.
  const file = join(folder, "taken.json");
  mkdirSync(file);
  const place = await openingFrom(file, [WIDE], (error) => errors.push(error));
  assert.deepEqual(place, { bounds: USUAL, keeping: false, maximized: false });
  assert.equal(errors.length, 1);
  assert.ok(statSync(file).isDirectory());
  // It cannot be written either, which the person hears of once, however often they move the window.
  const saves = placeSaver(file, (error) => errors.push(error));
  for (const x of [1, 2, 3]) saves({ ...PLACE, x });
  assert.equal(errors.length, 2);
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
