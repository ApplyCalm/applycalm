import assert from "node:assert/strict";
import { test } from "node:test";
import { CV_FILE_BYTES_MAX, type CvFileRow, HEAD_BYTES } from "../../../src/shared/import.ts";
import type { ImportReview } from "../../../src/shared/import-review.ts";
import { droppedFile, filesOf, readSave, viewOf } from "../../../src/renderer/cv-import/live.ts";
import { FIELD, startingFields } from "../../../src/renderer/cv-import/view.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROWS: readonly CvFileRow[] = [
  { id: "1", name: "rana-support.pdf", kind: "pdf", size: 188_416, state: "read" },
  { id: "2", name: "rana-support.docx", kind: "docx", size: 1, state: "read" },
  { id: "3", name: "notes.pages", size: 2048, state: "notCv" },
  { id: "4", name: "rana-support.pdf", size: null, state: "added" },
];
const REVIEW: ImportReview = {
  cvs: [
    { file: "rana-support.pdf", language: "en", name: "Support", title: "Support engineer" },
    { file: "rana-support.docx", language: "en", name: "Support 2", title: "" },
  ],
  contact: [{ field: "phone", choices: ["+44 7700 900481", "+44 7700 900127"] }],
  groups: [
    {
      org: "Orchard Lane",
      role: "Support engineer",
      from: "2021",
      to: null,
      known: false,
      entries: [
        { id: "orchard", type: "role", title: "Support engineer", text: "", skills: [], files: [] },
        { id: "help", type: "project", title: "Help pages", text: "", skills: [], files: [] },
      ],
    },
  ],
  newSkills: [],
  nameMissing: false,
};

/** A review form's fields as the person left them. */
const formWith =
  (fields: Readonly<Record<string, string>>) =>
  (name: string): string =>
    fields[name] ?? "";

void test("each file shows its kind, its size in kilobytes and its state", () => {
  assert.deepEqual(filesOf(ROWS, false), [
    { id: "1", name: "rana-support.pdf", kind: "PDF", kilobytes: 184, state: "read" },
    { id: "2", name: "rana-support.docx", kind: "DOCX", kilobytes: 1, state: "read" },
    { id: "3", name: "notes.pages", kilobytes: 2, state: "notCv" },
    { id: "4", name: "rana-support.pdf", state: "added" },
  ]);
});

void test("while the agent runs, each file read is being sorted, and the others keep their state", () => {
  assert.deepEqual(
    filesOf(ROWS, true).map((file) => file.state),
    ["sorting", "sorting", "notCv", "added"],
  );
});

void test("each answer of a run becomes the page's step, with the files beside it", () => {
  const files = filesOf(ROWS, false);
  assert.deepEqual(viewOf({ kind: "found", review: REVIEW }, files), {
    step: "review",
    review: REVIEW,
  });
  assert.deepEqual(viewOf({ kind: "nothing" }, files), { step: "nothing", files });
  assert.deepEqual(viewOf({ kind: "provider", provider: "https://llm.example.com/v1" }, files), {
    step: "provider",
    files,
    provider: "https://llm.example.com/v1",
  });
  const each = { provider: "Amazon Bedrock", eachTime: true } as const;
  assert.deepEqual(viewOf({ kind: "provider", ...each }, files), {
    step: "provider",
    files,
    ...each,
  });
  assert.deepEqual(viewOf({ kind: "refused", reason: "signedOut" }, files), {
    step: "refused",
    files,
    reason: "signedOut",
  });
  const resetsAt = "2026-12-03T14:00:00.000Z";
  assert.deepEqual(viewOf({ kind: "refused", reason: "usageLimit", resetsAt }, files), {
    step: "refused",
    files,
    reason: "usageLimit",
    resetsAt: new Date(resetsAt),
  });
  // A run the person stopped goes back to the files, with no notice.
  assert.deepEqual(viewOf({ kind: "cancelled" }, files), { step: "ready", files });
  // So does a run whose answer was on its way when the person pressed Stop.
  for (const result of [{ kind: "found", review: REVIEW }, { kind: "nothing" }] as const)
    assert.deepEqual(viewOf(result, files, true), { step: "ready", files });
});

void test("a refusal over the provider comes as its question, so one as a refusal is an error", () => {
  assert.throws(() => viewOf({ kind: "refused", reason: "provider" }, []));
});

void test("Save sends the names, the chosen facts and the ticked entries, trimmed", () => {
  const read = readSave(
    REVIEW,
    formWith({
      [FIELD.cvName(0)]: " Support ",
      [FIELD.cvTitle(0)]: "Support engineer",
      [FIELD.cvName(1)]: "Support, longer",
      [FIELD.contact("phone")]: "+44 7700 900127",
      [FIELD.keep("help")]: "on",
      // The review starts each entry's name as the agent found it.
      [FIELD.entryName("help")]: "Help pages",
    }),
  );
  assert.deepEqual(read, {
    input: {
      cvs: [
        { file: "rana-support.pdf", name: "Support", title: "Support engineer" },
        { file: "rana-support.docx", name: "Support, longer", title: "" },
      ],
      contact: { phone: "+44 7700 900127" },
      keep: ["help"],
    },
  });
});

void test("a CV with no name is not sent, and its field says so", () => {
  const read = readSave(REVIEW, formWith({ [FIELD.cvName(0)]: "Support", [FIELD.cvName(1)]: " " }));
  assert.deepEqual(read, { problems: { [FIELD.cvName(1)]: "required" } });
});

void test("a dropped file goes whole, and one past the limit by its size and first bytes", async () => {
  const small = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], "cv.pdf");
  const dropped = await droppedFile(small);
  assert.ok("bytes" in dropped);
  assert.deepEqual([...dropped.bytes], [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
  const big = new File([new Uint8Array(CV_FILE_BYTES_MAX + 1).fill(0x25)], "scan.pdf");
  const head = await droppedFile(big);
  assert.deepEqual(head, {
    name: "scan.pdf",
    size: CV_FILE_BYTES_MAX + 1,
    head: new Uint8Array(HEAD_BYTES).fill(0x25),
  });
});

void test("the review starts as the agent found it, with the first of each fact and every entry ticked", () => {
  const start = startingFields(REVIEW);
  assert.deepEqual(
    readSave(REVIEW, (name) => start[name] ?? ""),
    {
      input: {
        cvs: [
          { file: "rana-support.pdf", name: "Support", title: "Support engineer" },
          { file: "rana-support.docx", name: "Support 2", title: "" },
        ],
        contact: { phone: "+44 7700 900481" },
        keep: ["orchard", "help"],
      },
    },
  );
});

void test("with no name in any file or the profile, Save sends the name written, and waits for one", () => {
  const unnamed = { ...REVIEW, contact: [], nameMissing: true };
  const names = { [FIELD.cvName(0)]: "Support", [FIELD.cvName(1)]: "Support 2" };
  assert.deepEqual(readSave(unnamed, formWith({ ...names, [FIELD.fullName]: " " })), {
    problems: { [FIELD.fullName]: "required" },
  });
  const read = readSave(unnamed, formWith({ ...names, [FIELD.fullName]: " Rana Example " }));
  assert.deepEqual("input" in read ? read.input.contact : undefined, { fullName: "Rana Example" });
});

/** The review's fields as they start, with `edits` written over them. */
const startedWith =
  (review: ImportReview, edits: Readonly<Record<string, string>>) =>
  (name: string): string =>
    ({ ...startingFields(review), ...edits })[name] ?? "";

void test("Save sends each kept entry the person edited, in their words, and no other", () => {
  const read = readSave(
    REVIEW,
    startedWith(REVIEW, {
      [FIELD.entryName("help")]: " Help centre pages ",
      [FIELD.entryText("help")]: "Wrote the help pages.\n\n  Cut the refund tickets. ",
      [FIELD.entrySkills("help")]: "Writing، SQL",
    }),
  );
  assert.deepEqual("input" in read ? read.input.edits : undefined, [
    {
      id: "help",
      title: "Help centre pages",
      bullets: ["Wrote the help pages.", "Cut the refund tickets."],
      skills: ["Writing", "SQL"],
    },
  ]);
});

void test("an edit of an unticked entry is not sent, and an entry left with no name is flagged", () => {
  const unticked = readSave(
    REVIEW,
    startedWith(REVIEW, { [FIELD.keep("help")]: "", [FIELD.entryName("help")]: "Help centre" }),
  );
  assert.equal("input" in unticked && "edits" in unticked.input, false);
  const unnamed = readSave(REVIEW, startedWith(REVIEW, { [FIELD.entryName("help")]: " " }));
  assert.deepEqual(unnamed, { problems: { [FIELD.entryName("help")]: "required" } });
});
