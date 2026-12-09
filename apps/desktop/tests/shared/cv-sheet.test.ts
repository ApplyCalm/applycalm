// What the page takes as an application's saved PDF from the main process (rule 26).
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSavedPdf, SAVED_PDF_BYTES_MAX } from "../../src/shared/cv-sheet.ts";

void test("the page takes a saved PDF's bytes up to 10 MiB, and nothing larger or else", () => {
  const most = new Uint8Array(SAVED_PDF_BYTES_MAX);
  assert.equal(parseSavedPdf(most), most);
  assert.throws(() => parseSavedPdf(new Uint8Array(SAVED_PDF_BYTES_MAX + 1)));
  assert.throws(() => parseSavedPdf([37, 80, 68, 70]));
  assert.throws(() => parseSavedPdf("%PDF-1.7"));
});
