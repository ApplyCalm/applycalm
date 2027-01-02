import assert from "node:assert/strict";
import { test } from "node:test";
import type { ImportReview } from "@applycalm/core/import-review";
import { CV_FILE_BYTES_MAX, type CvFileRow, HEAD_BYTES } from "../../../src/shared/import.ts";
import type { FindAnswer } from "../../../src/shared/import-review.ts";
import type { ImportState } from "../../../src/shared/import-state.ts";
import { droppedFile, filesOf, viewOf } from "../../../src/renderer/cv-import/live.ts";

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

/** The import on the first of ROWS, at `phase`. */
const REST = { id: 1, opening: false, stopping: false, late: [], saved: null } as const;
const at = (phase: ImportState["phase"], opening = false) =>
  viewOf({ ...REST, files: ROWS.slice(0, 1), phase, opening });
const FILES = filesOf(ROWS.slice(0, 1), false);

void test("an import with no file chooses, and one with files waits, reads or failed", () => {
  const none = { ...REST, files: [], phase: { kind: "files" } } as const;
  assert.deepEqual(viewOf(none), { step: "choose" });
  assert.deepEqual(viewOf({ ...none, opening: true }), { step: "choose", opening: true });
  assert.deepEqual(at({ kind: "files" }), { step: "ready", files: FILES });
  assert.deepEqual(at({ kind: "files" }, true), { step: "ready", files: FILES, opening: true });
  assert.deepEqual(at({ kind: "failed" }), { step: "failed", files: FILES });
  const sorting = filesOf(ROWS.slice(0, 1), true);
  const since = "2026-12-03T14:00:00.000Z";
  assert.deepEqual(at({ kind: "reading", since }), {
    step: "reading",
    files: sorting,
    since: new Date(since),
  });
});

void test("a review comes back with what the person changed, and says that a Save failed", () => {
  const review = {
    kind: "review",
    id: 4,
    review: REVIEW,
    values: { "cv-0-name": "Help" },
    saveFailed: false,
    saving: false,
  } as const;
  const shown = {
    step: "review",
    id: 4,
    review: REVIEW,
    values: { "cv-0-name": "Help" },
    leftOut: [],
  };
  assert.deepEqual(at(review), shown);
  assert.deepEqual(at({ ...review, saveFailed: true }), { ...shown, saveFailed: true });
  assert.deepEqual(at({ ...review, saving: true }), { ...shown, saving: true });
  // Each file with no CV shows before Save, by name and once.
  const all = viewOf({ ...REST, files: ROWS, phase: review });
  assert.deepEqual(all.step === "review" && all.leftOut, ["notes.pages"]);
});

void test("each answer of a run becomes the page's step, with the files beside it", () => {
  const ran = { cli: "claude" } as const;
  const answered = (result: FindAnswer) => at({ kind: "answered", result, ran });
  assert.deepEqual(answered({ kind: "nothing" }), { step: "nothing", files: FILES });
  const provider = "https://llm.example.com/v1";
  assert.deepEqual(answered({ kind: "provider", provider }), {
    step: "provider",
    files: FILES,
    provider,
  });
  assert.deepEqual(answered({ kind: "provider", provider, eachTime: true }), {
    step: "provider",
    files: FILES,
    provider,
    eachTime: true,
  });
  const refused = { step: "refused", files: FILES, ran };
  assert.deepEqual(answered({ kind: "refused", reason: "signedOut" }), {
    ...refused,
    reason: "signedOut",
  });
  const resetsAt = "2026-12-03T14:00:00.000Z";
  assert.deepEqual(answered({ kind: "refused", reason: "usageLimit", resetsAt }), {
    ...refused,
    reason: "usageLimit",
    resetsAt: new Date(resetsAt),
  });
  assert.deepEqual(answered({ kind: "refused", reason: "cliFailed", step: "startup" }), {
    ...refused,
    reason: "cliFailed",
    stoppedAt: "startup",
  });
});

void test("files held back as the AI changed stand beside that, ready to be read again", () => {
  const now = { account: null, model: null, effort: null, serviceTier: null };
  const result = { kind: "agentChanged", now } as const;
  assert.deepEqual(at({ kind: "answered", result, ran: {} }), {
    step: "agentChanged",
    files: FILES,
  });
});

void test("a refusal over the provider comes as its question, so one as a refusal is an error", () => {
  const result = { kind: "refused", reason: "provider" } as const;
  assert.throws(() => at({ kind: "answered", result, ran: {} }), /refused over its provider/u);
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
