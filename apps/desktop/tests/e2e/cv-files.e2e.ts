// CV import's files through the real app: the page sends dropped files' bytes, the main process
// reads them, and the page gets each file's state, never its text (ARCHITECTURE §7, step 1).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CV_FILE_BYTES_MAX } from "../../src/shared/import.ts";
import { freshFolder, LIMIT, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const ENGLISH = { language: "en", appearance: "light" } as const;

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test files.
const fixture = (name: string) => [
  ...readFileSync(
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
];

interface Sent {
  readonly name: string;
  readonly bytes: readonly number[];
}

/** What the page's own bridge answers when the person drops these files on a new import. */
async function dropped(files: readonly Sent[]) {
  await window.applycalm.startCvImport();
  const rows = await window.applycalm.addCvFiles(
    files.map((file) => ({ name: file.name, bytes: new Uint8Array(file.bytes) })),
  );
  return rows.map((row) => ({ ...row }));
}

void test(
  "dropped files are read in the main process, and the page sees no text",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("cv-files"), ENGLISH);
    try {
      const rows = await app.page.evaluate(dropped, [
        { name: "rana.pdf", bytes: fixture("cv.pdf") },
        { name: "رنا.docx", bytes: fixture("cv.docx") },
        { name: "notes.pdf", bytes: [...new TextEncoder().encode("Just some notes")] },
      ]);
      assert.deepEqual(
        rows.map(({ name, kind, state }) => ({ name, kind, state })),
        [
          { name: "rana.pdf", kind: "pdf", state: "read" },
          { name: "رنا.docx", kind: "docx", state: "read" },
          { name: "notes.pdf", kind: undefined, state: "notCv" },
        ],
      );
      assert.doesNotMatch(JSON.stringify(rows), /Rana/, "no text reaches the page");
      const left = await app.page.evaluate((id) => window.applycalm.removeCvFile(id), "1");
      assert.deepEqual(
        left.map((row) => row.name),
        ["رنا.docx", "notes.pdf"],
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "the main process refuses a file past the size limit sent with its bytes",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("cv-files-big"), ENGLISH);
    try {
      const refused = await app.page.evaluate(async (size) => {
        try {
          await window.applycalm.addCvFiles([{ name: "big.pdf", bytes: new Uint8Array(size) }]);
          return false;
        } catch {
          return true;
        }
      }, CV_FILE_BYTES_MAX + 1);
      assert.equal(refused, true);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
