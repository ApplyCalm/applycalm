// CV import's files through the real app: the page sends dropped files' bytes, the main process
// reads them, and the page gets each file's state, never its text (ARCHITECTURE §7, step 1).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import { AddCvFilesSchema, CV_FILE_BYTES_MAX } from "../../src/shared/import.ts";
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
  await window.applycalm.startCvImport("files");
  const { id } = await window.applycalm.openCvImport(null);
  const rows = await window.applycalm.addCvFiles(
    id,
    files.map((file) => ({ name: file.name, bytes: new Uint8Array(file.bytes) })),
  );
  return rows.map((row) => ({ ...row }));
}

void test(
  "dropped files are read in the main process, the page sees no text, and one past the size limit is refused with its bytes, and taken by its size and head",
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
      const refused = await app.page.evaluate(async (size) => {
        const { id } = await window.applycalm.openCvImport(null);
        try {
          await window.applycalm.addCvFiles(id, [{ name: "big.pdf", bytes: new Uint8Array(size) }]);
          return false;
        } catch {
          return true;
        }
      }, CV_FILE_BYTES_MAX + 1);
      assert.equal(refused, true);
      // The limit alone refuses it, as the page sends one that is a byte shorter whole.
      const taken = [CV_FILE_BYTES_MAX, CV_FILE_BYTES_MAX + 1].map((size) =>
        Schema.is(AddCvFilesSchema)({
          to: 1,
          files: [{ name: "big.pdf", bytes: new Uint8Array(size) }],
        }),
      );
      assert.deepEqual(taken, [true, false]);
      const big = await app.page.evaluate(async (size) => {
        const head = new TextEncoder().encode("%PDF-1.7");
        const { id } = await window.applycalm.openCvImport(null);
        const added = await window.applycalm.addCvFiles(id, [{ name: "big.pdf", size, head }]);
        return added
          .filter(({ name }) => name === "big.pdf")
          .map(({ kind, state }) => ({ kind, state }));
      }, CV_FILE_BYTES_MAX + 1);
      assert.deepEqual(big, [{ kind: "pdf", state: "tooBig" }], "sent by its size and head");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
