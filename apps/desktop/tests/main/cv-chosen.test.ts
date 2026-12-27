import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addChosen, readChosen } from "../../src/main/cv-chosen.ts";
import { openCvImport } from "../../src/main/cv-files.ts";
import { CV_FILE_BYTES_MAX } from "../../src/shared/import.ts";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test files.
const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "..",
        "..",
        "..",
        "..",
        "packages",
        "resume-engine",
        "tests",
        "fixtures",
        name,
      ),
    ),
  );
const folder = () => mkdtempSync(join(tmpdir(), "applycalm-chosen-"));
const place = (dir: string, name: string, bytes: Uint8Array) => {
  writeFileSync(join(dir, name), bytes);
  return join(dir, name);
};

void test("a chosen file that will not open is shown as such, and the others are still read", async () => {
  const dir = folder();
  const rows = await addChosen(openCvImport(), [
    place(dir, "a.pdf", fixture("cv.pdf")),
    join(dir, "missing.pdf"),
    place(dir, "c.docx", fixture("cv.docx")),
  ]);
  assert.deepEqual(
    rows.map(({ name, state }) => ({ name, state })),
    [
      { name: "a.pdf", state: "read" },
      { name: "missing.pdf", state: "unopened" },
      { name: "c.docx", state: "read" },
    ],
  );
});

void test("the bytes of a chosen file hold no more memory than the file", async () => {
  const bytes = fixture("cv.pdf");
  const chosen = await readChosen(place(folder(), "a.pdf", bytes));
  assert.ok("bytes" in chosen);
  assert.deepEqual(chosen.bytes, bytes);
  assert.equal(chosen.bytes.buffer.byteLength, bytes.byteLength);
});

void test("a chosen file one byte past the limit is turned away by what was read", async () => {
  const dir = folder();
  const big = new Uint8Array(CV_FILE_BYTES_MAX + 1);
  big.set(new TextEncoder().encode("%PDF-1.7"));
  const run = openCvImport();
  const [row] = await addChosen(run, [place(dir, "big.pdf", big)]);
  assert.deepEqual(row && { kind: row.kind, state: row.state, size: row.size }, {
    kind: "pdf",
    state: "tooBig",
    size: CV_FILE_BYTES_MAX + 1,
  });
  assert.deepEqual(run.read(), []);
});

void test("a chosen file of the limit's size exactly is read", async () => {
  const dir = folder();
  const full = new Uint8Array(CV_FILE_BYTES_MAX);
  full.set(fixture("cv.pdf"));
  const [row] = await addChosen(openCvImport(), [place(dir, "full.pdf", full)]);
  assert.notEqual(row?.state, "tooBig");
});

void test("a chosen file of a name the import holds is turned away before it is read", async () => {
  const run = openCvImport();
  await run.add([{ name: "rana.pdf", bytes: fixture("cv.pdf") }]);
  const rows = await addChosen(run, [place(folder(), "rana.pdf", fixture("cv.docx"))]);
  assert.deepEqual(rows[1] && { state: rows[1].state, size: rows[1].size }, {
    state: "added",
    size: null,
  });
  assert.equal(run.read().length, 1);
});
