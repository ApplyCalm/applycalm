import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf, proposalsIn } from "../../../src/renderer/workspace/live-job.ts";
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

const card = { language: "en", name: "Rana Example", headline: "Engineer", sections: [] };
const asked = run(
  [
    { kind: "tailor", cv: 3, patches: [], at: at(28) },
    { kind: "tailorAsked", at: at(30) },
  ],
  "ended",
  2,
);
const cards = (shown: ReturnType<typeof applicationOf>) =>
  shown.feed.filter((item) => item.kind === "cv");

void test("while the agent works on the person's comments the card waits on it, not on the person", () => {
  const job = view([asked, run([], "working", 3)], { fillDue: false, working: true });
  const shown = applicationOf({ ...job, tailored: card }, WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  assert.deepEqual(
    cards(shown).map((item) => item.kind === "cv" && item.revising),
    [true],
  );
});

void test("the card waits on the agent from the send on, before its turn is at work", () => {
  const job = view([asked], { fillDue: false, goingOn: true });
  const shown = applicationOf({ ...job, tailored: card }, WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  assert.deepEqual(
    cards(shown).map((item) => item.kind === "cv" && item.revising),
    [true],
  );
});

void test("changes that wait on the person do so while the turn that proposed them still closes", () => {
  const revised = run([{ kind: "tailor", cv: 3, patches: [], at: at(38) }], "ended", 3);
  const job = view([asked, revised], { fillDue: false, status: "needsYou", goingOn: true });
  const shown = applicationOf({ ...job, tailored: card }, WORDS, NOW);
  assert.equal(shown.waiting, "cvChanges");
  assert.deepEqual(
    cards(shown).map((item) => item.kind === "cv" && item.revising),
    [undefined],
  );
});

void test("once that turn stopped, the changes on the card can be approved again", () => {
  const stopped = run([{ kind: "ended", reason: "stopped", at: at(35) }], "failed", 3);
  const job = view([asked, stopped], { fillDue: false, status: "needsYou" });
  const application = applicationOf({ ...job, tailored: card }, WORDS, NOW);
  assert.equal(application.waiting, "cvChanges");
  const [shown] = cards(application);
  assert.ok(shown?.kind === "cv");
  assert.equal(shown.revising, undefined);
});

void test("the changes the agent proposed after the comments show on one card, in their own run", () => {
  const revised = run([{ kind: "tailor", cv: 3, patches: [], at: at(38) }], "ended", 3);
  const job = view([asked, revised], { fillDue: false, status: "needsYou" });
  const shown = applicationOf({ ...job, tailored: card }, WORDS, NOW);
  assert.equal(shown.waiting, "cvChanges");
  assert.deepEqual(
    cards(shown).map((item) => item.at),
    [new Date(at(38))],
  );
  assert.equal(proposalsIn(job), 2);
});
