import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, run, view, NOW, WORDS } from "./fill-view.ts";

const proposal = run([{ kind: "tailor", cv: 3, patches: [], at: at(28) }], "ended", 2);

void test("a withheld CV explains how to correct it without asking for approval", () => {
  const job = view([proposal], { fillDue: false, status: "needsYou" });
  const shown = applicationOf(job, WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  assert.equal(
    shown.feed.find((item) => item.kind === "cv"),
    undefined,
  );
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ended",
    at: new Date(at(28)),
    reason: "excludedCvCard",
  });
});

void test("an approved CV whose saved copy is gone says so, and blames no excluded entry", () => {
  const approval = { kind: "tailorApproved", kept: [], file: "resume.pdf", at: at(30) } as const;
  const approved = run([{ kind: "tailor", cv: 3, patches: [], at: at(28) }, approval], "ended", 2);
  const shown = applicationOf(view([approved], { fillDue: false }), WORDS, NOW);
  assert.deepEqual(
    shown.feed.filter((item) => item.kind === "ended" || item.kind === "cv"),
    [{ kind: "ended", at: new Date(at(28)), reason: "savedCvGone" }],
  );
});

void test("a new tailoring attempt retires the earlier instruction to correct the CV", () => {
  const failure = run([{ kind: "ended", reason: "excludedCv", at: at(27) }], "failed");
  const job = view([failure, proposal], { fillDue: false, status: "needsYou" });
  const shown = applicationOf(
    {
      ...job,
      tailored: { language: "en", name: "Rana Example", headline: "Engineer", sections: [] },
    },
    WORDS,
    NOW,
  );
  assert.ok(shown.feed.some((item) => item.kind === "cv"));
  assert.equal(
    shown.feed.some((item) => item.kind === "ended"),
    false,
  );
});
