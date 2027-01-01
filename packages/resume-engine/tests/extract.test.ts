import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { type CvKind, memoizeAsync, textOf } from "../src/extract.ts";
import { isBrokenPdf } from "../src/pdf-text.ts";

// Made-up CVs only (AGENTS.md, rule 8): Electron printed the PDFs, and macOS's textutil wrote the DOCX.
const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const read = (kind: CvKind, name: string) =>
  textOf({ kind, bytes: new Uint8Array(readFileSync(join(fixtures, name))) });

const LINES = [
  "Rana Example",
  "Support engineer who writes the help pages",
  "Orchard Lane, Support Engineer, 2021 to now",
  "Wrote the help pages for the billing page.",
  "رنا مثال، مهندسة دعم في أورتشارد لين",
];

// The font Electron printed the PDF with maps two Arabic letters to their Persian code points, so
// the test compares letters, not code points: ی for ي and ھ for ه.
const letters = (line: string) => line.replaceAll("ی", "ي").replaceAll("ھ", "ه").trim();

for (const [kind, name] of [
  ["pdf", "cv.pdf"],
  ["docx", "cv.docx"],
] as const)
  void test(`a ${kind} CV gives its text, each line whole, Arabic included`, async () => {
    const lines = (await read(kind, name)).split("\n").map(letters);
    for (const line of LINES) assert.ok(lines.includes(line), `${line} in ${lines.join(" | ")}`);
  });

void test("a PDF with no text gives none, so the person can be told it holds only pictures", async () => {
  assert.equal((await read("pdf", "blank.pdf")).trim(), "");
});

void test("a file that is not the kind it claims fails, and gives no text", async () => {
  await assert.rejects(read("pdf", "cv.docx"), isBrokenPdf);
  await assert.rejects(read("docx", "cv.pdf"));
});

void test("memoizeAsync retries after a rejection and caches after success", async () => {
  let calls = 0;
  const load = memoizeAsync(async () => {
    calls += 1;
    if (calls === 1) throw new Error("transient load failure");
    return "loaded";
  });
  await assert.rejects(load(), /transient load failure/);
  assert.equal(await load(), "loaded");
  assert.equal(await load(), "loaded");
  assert.equal(calls, 2);
});
