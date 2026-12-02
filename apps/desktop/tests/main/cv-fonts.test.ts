import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CV_FACES, readCvFonts } from "../../src/main/cv-fonts.ts";

function withFolder(body: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "cv-fonts-"));
  return body(folder).finally(() => rmSync(folder, { recursive: true, force: true }));
}

void test("each face of a CV is read into the page as a data address", () =>
  withFolder(async (folder) => {
    for (const face of CV_FACES) writeFileSync(join(folder, face.file), face.file);
    const fonts = await readCvFonts((face) => join(folder, face.file));
    assert.deepEqual(
      fonts.map((font) => [font.family, font.weight]),
      CV_FACES.map((face) => [face.family, face.weight]),
    );
    const first = CV_FACES[0];
    assert.ok(first !== undefined);
    assert.equal(
      fonts[0]?.source,
      `data:font/woff2;base64,${Buffer.from(first.file).toString("base64")}`,
    );
  }));

void test("a missing font file stops the print, so no CV goes out in a fallback face", () =>
  withFolder(async (folder) => {
    await assert.rejects(
      readCvFonts((face) => join(folder, face.file)),
      /ENOENT/,
    );
  }));

void test("the faces cover Latin and Arabic text, in the two weights the template uses", () => {
  const families = new Set(CV_FACES.map((face) => face.family));
  assert.deepEqual([...families], ["IBM Plex Sans", "IBM Plex Sans Arabic"]);
  for (const family of families) {
    const weights = CV_FACES.filter((face) => face.family === family).map((face) => face.weight);
    assert.deepEqual(weights, [400, 500]);
  }
});
