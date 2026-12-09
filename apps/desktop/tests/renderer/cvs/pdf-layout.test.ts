// Where the PDF viewer lays its pages, as T3 Code's pdfLayout.ts does (browser-panels.md rows 302
// and 303).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  currentPdfPage,
  PDF_MAX_ZOOM,
  PDF_MIN_ZOOM,
  pdfAnchoredTop,
  pdfPageOffsets,
  pdfPageScrollTop,
  pdfPageWidth,
  stepPdfZoom,
  pdfZoomAnchor,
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

void test("Fit width fills the view less a gap each side, and a zoom keeps the page's own size", () => {
  assert.deepEqual(pdfPageWidth(632, 600, null), { scale: 1, width: 600 });
  assert.deepEqual(pdfPageWidth(632, 600, 1.5), { scale: 1.5, width: 900 });
  // A view too narrow for its gaps still draws the page one pixel wide.
  assert.equal(pdfPageWidth(20, 600, null).width, 1);
});

void test("Zoom in and Zoom out step by a quarter and stop at their limits", () => {
  assert.equal(stepPdfZoom(1, 1), 1.25);
  assert.equal(stepPdfZoom(1, -1), 0.75);
  assert.equal(stepPdfZoom(PDF_MAX_ZOOM, 1), PDF_MAX_ZOOM);
  assert.equal(stepPdfZoom(PDF_MIN_ZOOM, -1), PDF_MIN_ZOOM);
});

void test("a zoom keeps the place in view on the page it was on", () => {
  // 100 px down the second page at 612 wide is 200 px down it at twice the width.
  const anchor = pdfZoomAnchor(offsets, 3, (offsets[1] ?? 0) - 16 + 100);
  assert.deepEqual(anchor, { page: 1, at: 100 });
  const wider = pdfPageOffsets(ratios, 1224);
  assert.equal(pdfAnchoredTop(wider, anchor, 612, 1224), (wider[1] ?? 0) - 16 + 200);
});
