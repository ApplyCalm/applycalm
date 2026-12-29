import assert from "node:assert/strict";
import { test } from "node:test";
import { savedHere, shownView, stillFailed } from "../../../src/renderer/cv-import/shown-view.ts";
import type { ImportState } from "../../../src/shared/import-state.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROW = { id: "1", name: "rana.pdf", kind: "pdf", size: 1024, state: "read" } as const;
const FILE = { id: "1", name: "rana.pdf", kind: "PDF", kilobytes: 1, state: "read" };
const FILES: ImportState = {
  files: [ROW],
  phase: { kind: "files" },
  id: 1,
  opening: false,
  stopping: false,
  late: [],
  saved: null,
};
const SINCE = "2026-12-03T14:00:00.000Z";
const READING: ImportState = { ...FILES, phase: { kind: "reading", since: SINCE } };
const REVIEW: ImportState = {
  ...FILES,
  phase: {
    kind: "review",
    id: 4,
    review: { cvs: [], contact: [], groups: [], newSkills: [], nameMissing: false },
    values: {},
    saveFailed: false,
    saving: false,
  },
};
const IDLE = {
  failed: undefined,
  adding: false,
  finding: false,
  stopped: false,
  saving: false,
};

void test("an import that could not be read says so, whatever else goes on, and offers no other step", () => {
  assert.deepEqual(shownView({ unread: true }, IDLE), { step: "unread" });
  assert.deepEqual(shownView({ unread: true }, { ...IDLE, failed: "step", finding: true }), {
    step: "unread",
  });
});

void test("before the import is read the page has nothing to show, and a step that failed says so", () => {
  assert.equal(shownView(undefined, IDLE), undefined);
  assert.deepEqual(shownView(undefined, { ...IDLE, failed: "step" }), {
    step: "failed",
    files: [],
  });
});

void test("a step that failed in the app keeps the files beside it, and a run at work goes first", () => {
  const failed = { ...IDLE, failed: "step" } as const;
  assert.deepEqual(shownView({ state: FILES }, failed), { step: "failed", files: [FILE] });
  assert.equal(shownView({ state: READING }, failed)?.step, "reading");
  assert.equal(shownView({ state: FILES }, { ...IDLE, finding: true })?.step, "reading");
});

void test("a review holds Start over while its Save is under way, and says which Save failed", () => {
  const shown = shownView({ state: REVIEW }, IDLE);
  assert.ok(shown?.step === "review");
  assert.equal(shown.saving, undefined);
  const saving = shownView({ state: REVIEW }, { ...IDLE, saving: true });
  assert.equal(saving?.step === "review" && saving.saving, true);
  const refused = shownView({ state: REVIEW }, { ...IDLE, failed: { save: 4 } });
  assert.equal(refused?.step === "review" && refused.saveFailed, true);
  const older = shownView({ state: REVIEW }, { ...IDLE, failed: { save: 3 } });
  assert.equal(older?.step === "review" && older.saveFailed, undefined);
});

void test("Stop says that the run is stopping until it has ended, and then that nothing was kept", () => {
  const pressed = { ...IDLE, stopped: true };
  const reading = shownView({ state: READING }, { ...pressed, finding: true });
  assert.equal(reading?.step === "reading" && reading.stopping, true);
  // The main process is back at the files before the AI's program has ended.
  const ending = shownView({ state: FILES }, { ...pressed, finding: true });
  assert.equal(ending?.step === "reading" && ending.stopping, true);
  assert.deepEqual(shownView({ state: FILES }, pressed), {
    step: "ready",
    files: [FILE],
    stopped: true,
  });
});

void test("a page opened anew says that a stopped run still ends, and offers no other", () => {
  const ending = shownView({ state: { ...FILES, stopping: true } }, IDLE);
  assert.deepEqual(ending, {
    step: "reading",
    files: [{ ...FILE, state: "sorting" }],
    stopping: true,
  });
  // With no file left, the person can add others meanwhile.
  assert.equal(shownView({ state: { ...FILES, files: [], stopping: true } }, IDLE)?.step, "choose");
});

void test("a run says since when it reads, from the main process's word of it", () => {
  const finding = { ...IDLE, finding: true };
  const known = shownView({ state: READING }, finding);
  assert.deepEqual(known?.step === "reading" && known.since, new Date(SINCE));
  const early = shownView({ state: FILES }, finding);
  assert.equal(early?.step === "reading" && early.since, undefined);
});

void test("files the page still reads count as being opened", () => {
  const adding = shownView({ state: FILES }, { ...IDLE, adding: true });
  assert.equal(adding?.step === "ready" && adding.opening, true);
});

void test("a drop that failed says so once the drops after it are read", () => {
  const failed = { ...IDLE, failed: "step" } as const;
  const adding = shownView({ state: FILES }, { ...failed, adding: true });
  assert.equal(adding?.step === "ready" && adding.opening, true);
  assert.equal(shownView({ state: FILES }, failed)?.step, "failed");
});

void test("a Save leads on the page that saw its review, or that was read as it ran, and no other", () => {
  const result = { kind: "saved", cvs: [1], leftOut: [] } as const;
  const saved = { review: 4, during: false, result };
  assert.equal(savedHere(FILES, 4), undefined);
  assert.equal(savedHere({ ...FILES, saved }, 4), saved);
  assert.equal(savedHere({ ...FILES, saved }, undefined), undefined);
  assert.equal(savedHere({ ...FILES, saved }, 3), undefined);
  const during = { ...saved, during: true };
  assert.equal(savedHere({ ...FILES, saved: during }, undefined), during);
});

void test("a drop that failed is still told of when another is dropped before the queue ends", () => {
  assert.equal(stillFailed("step", 1), "step");
  assert.equal(stillFailed("step", 0), undefined);
});
