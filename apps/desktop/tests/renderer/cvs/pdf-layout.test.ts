// Where the PDF viewer lays its pages, as T3 Code's pdfLayout.ts does (browser-panels.md rows 302
// and 303).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  currentPdfPage,
  pdfPageOffsets,
  pdfPageScrollTop,
  pdfPageWidth,
  pdfResizedScrollTop,
  stepPdfZoom,
  visiblePdfPages,
} from "../../../src/renderer/cvs/pdf-layout.ts";

// A short banner page, a letter page, then a page half as tall as it is wide.
const ratios = [140 / 612, 792 / 612, 306 / 612];
const offsets = pdfPageOffsets(ratios, 612);

void test("pages stack with a gap before, between and after them", () => {
  assert.deepEqual(offsets, [16, 172, 980, 1302]);
});

void test("a jump to each page makes it the current page", () => {
  for (const index of [0, 1, 2])
    assert.equal(currentPdfPage(offsets, 3, pdfPageScrollTop(offsets, index)), index);
  assert.equal(pdfPageScrollTop(offsets, 7), 0);
});

void test("past the end of the last page, the last page is still the current one", () => {
  assert.equal(currentPdfPage(offsets, 3, 1400), 2);
});

void test("the pages within a view above and two views below are drawn", () => {
  const indexes = (scrollTop: number, height: number) =>
    visiblePdfPages(ratios, offsets, scrollTop, height).map((page) => page.index);
  assert.deepEqual(indexes(0, 100), [0, 1]);
  assert.deepEqual(indexes(1100, 100), [2]);
  assert.deepEqual(indexes(1100, 900), [1, 2]);
  // The last page starts 180 px, 1.8 views, below the bottom of a view that ends at 800.
  assert.deepEqual(indexes(700, 100), [1, 2]);
  assert.deepEqual(visiblePdfPages(ratios, offsets, 0, 100)[0], { index: 0, ratio: 140 / 612 });
});

void test("Fit width fills the view less a gap each side, and a zoom keeps the page's own size", () => {
  assert.deepEqual(pdfPageWidth(632, 600, null), { scale: 1, width: 600 });
  assert.deepEqual(pdfPageWidth(632, 600, 1.5), { scale: 1.5, width: 900 });
  // A view too narrow for its gaps still draws the page one pixel wide.
  assert.equal(pdfPageWidth(20, 600, null).width, 1);
});

void test("Zoom in and Zoom out step by a quarter and stay from 25% to 300%", () => {
  assert.equal(stepPdfZoom(1, 1), 1.25);
  assert.equal(stepPdfZoom(1, -1), 0.75);
  assert.equal(stepPdfZoom(3, 1), 3);
  assert.equal(stepPdfZoom(0.25, -1), 0.25);
  // A narrow page fit to a wide view starts past 300%, and Zoom out brings it within.
  assert.equal(stepPdfZoom(3.42, -1), 3);
});

void test("a new page width keeps the place in view on the page it was on", () => {
  // 100 px down the second page at 612 wide is 200 px down it at 1224 wide, whose top is at 312.
  assert.equal(pdfResizedScrollTop(ratios, { top: 172 - 16 + 100, width: 612 }, 1224), 496);
  // And 50 px down it at 306 wide, whose top is at 102.
  assert.equal(pdfResizedScrollTop(ratios, { top: 172 - 16 + 100, width: 612 }, 306), 136);
});

void test("a page whose top the screen rounded down stays the page in view at a wider width", () => {
  // At 151 wide the third page tops at 261.95. A screen of one pixel per point stops at 261, and
  // a view four times as wide would make the missing part of a pixel four.
  const small = pdfPageOffsets(ratios, 151);
  const top = pdfPageScrollTop(small, 2);
  assert.notEqual(top, Math.floor(top));
  const wide = pdfResizedScrollTop(ratios, { top: Math.floor(top), width: 151 }, 612);
  assert.equal(currentPdfPage(offsets, 3, wide), 2);
});
