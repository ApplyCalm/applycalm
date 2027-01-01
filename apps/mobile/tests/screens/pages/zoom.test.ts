import assert from "node:assert/strict";
import { test } from "node:test";
import {
  kept,
  pageAt,
  pagesIn,
  placed,
  stepped,
  toggled,
  ZOOMS,
} from "../../../src/screens/pages/zoom.ts";

const NONE: ReadonlyMap<number, number> = new Map();
const WHOLE = { width: 424, zoom: 1 };

void test("pages lie under one another, each in its own shape or in that of the first", () => {
  const { pages, height } = placed(
    3,
    new Map([
      [1, 1.5],
      [2, 0.5],
    ]),
    WHOLE,
  );
  assert.deepEqual(pages, [
    { number: 1, top: 12, width: 400, height: 600 },
    { number: 2, top: 624, width: 400, height: 200 },
    { number: 3, top: 836, width: 400, height: 600 },
  ]);
  assert.equal(height, 1448);
});

void test("a page nobody drew yet has the shape of an A4 sheet, and none is wider than nothing", () => {
  assert.equal(Math.round(placed(1, NONE, WHOLE).pages[0]?.height ?? 0), 566);
  assert.equal(placed(1, NONE, { width: 0, zoom: 1 }).pages[0]?.width, 0);
});

void test("every length grows with the zoom, so a point stays under the finger", () => {
  const whole = placed(4, NONE, WHOLE);
  for (const zoom of ZOOMS) {
    const close = placed(4, NONE, { ...WHOLE, zoom });
    assert.equal(close.pages.length, whole.pages.length);
    assert(Math.abs(close.height - whole.height * zoom) < 0.001);
    assert(Math.abs(close.room - whole.room * zoom) < 0.001);
    close.pages.forEach((page, at) => {
      const original = whole.pages[at];
      assert(original);
      assert(Math.abs(page.top - original.top * zoom) < 0.001);
      assert(Math.abs(page.width - original.width * zoom) < 0.001);
      assert(Math.abs(page.height - original.height * zoom) < 0.001);
    });
  }
  // The top of a page that lies at the finger is there after the zoom too.
  const offset = kept(500, 124, 2);
  assert.equal(624 * 2 - offset, 124);
  assert.equal(kept(0, 300, 0.5), 0);
});

void test("the pages in view are those with a part in it", () => {
  const { pages } = placed(3, new Map([[1, 1.5]]), WHOLE);
  assert.deepEqual(pagesIn(pages, 0, 500), [1]);
  assert.deepEqual(pagesIn(pages, 500, 700), [1, 2]);
  assert.deepEqual(pagesIn(pages, 613, 623), []);
  assert.equal(pageAt(pages, 0), 1);
  assert.equal(pageAt(pages, 700), 2);
  assert.equal(pageAt(pages, 9000), 3);
});

void test("the zoom goes a step closer or wider and ends at each end", () => {
  assert.equal(stepped(1, "in"), 1.5);
  assert.equal(stepped(3, "in"), undefined);
  assert.equal(stepped(3, "out"), 2);
  assert.equal(stepped(1, "out"), undefined);
  assert.equal(toggled(1), 2);
  for (const zoom of [1.5, 2, 3]) assert.equal(toggled(zoom), 1);
});
