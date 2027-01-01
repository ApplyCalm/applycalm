import assert from "node:assert/strict";
import { test } from "node:test";
import { turnedOff } from "../../../src/renderer/workspace/live-cv.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { workOnIn } from "../../../src/renderer/workspace/live-portal.ts";
import { proposalOf } from "../../../src/shared/cv-ask.ts";
import type { JobView } from "../../../src/shared/job.ts";
import { at, run, view, NOW, WORDS } from "./fill-view.ts";

const TAILORED = { language: "en", name: "Rana Example", headline: "Engineer", sections: [] };
const proposal = run([{ kind: "tailor", cv: 3, patches: [], at: at(28) }], "ended", 2);

const eventsOf = (job: JobView) => job.runs.flatMap(({ events }) => events);

void test("a withheld CV explains how to correct it without asking for approval", () => {
  const job = view([proposal], { fillDue: false, status: "needsYou" });
  const shown = applicationOf(job, WORDS, NOW);
  // It needs the person, as its status says, and has no CV they could approve.
  assert.equal(shown.waiting, "savedStatus");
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

void test("the person's approval of their own CV file says so, by the name they gave it", () => {
  const file = "original/Rana Example CV.pdf";
  const approval = { kind: "tailorApproved", kept: [], file, at: at(30) } as const;
  const approved = run([{ kind: "tailor", cv: 3, patches: [], at: at(28) }, approval], "ended", 2);
  const shown = applicationOf(view([approved], { fillDue: false }), WORDS, NOW);
  const line = shown.feed.findLast((item) => item.kind === "run");
  assert.deepEqual(line?.kind === "run" && line.steps.at(-1), {
    at: new Date(at(30)),
    step: "approvedOwnCv",
    detail: "Rana Example CV.pdf",
  });
});

void test("the approved CV card names the file that goes, and the one the form took once it holds another", () => {
  const approval = {
    kind: "tailorApproved",
    kept: [],
    file: "original/Rana Example CV.pdf",
    at: at(30),
  } as const;
  const cardAfter = (...files: string[]) => {
    const attached = files.map((file, index) => ({
      kind: "attached" as const,
      field: "Resume/CV",
      file,
      at: at(31 + index),
    }));
    const approved = run([
      { kind: "tailor", cv: 3, patches: [], at: at(28) },
      approval,
      ...attached,
    ]);
    const shown = applicationOf({ ...view([approved]), tailored: TAILORED }, WORDS, NOW);
    const card = shown.feed.find((item) => item.kind === "cv");
    return card?.kind === "cv" ? card.file : undefined;
  };
  assert.deepEqual(cardAfter(), { name: "Rana Example CV.pdf", whose: "own" });
  assert.deepEqual(cardAfter("resume.docx"), { name: "resume.docx", whose: "madeWord" });
  assert.deepEqual(cardAfter("letter.pdf"), { name: "Rana Example CV.pdf", whose: "own" });
});

void test("the approved card of an Arabic CV names the Word copy before the form has it, and a pack the PDF", () => {
  const approval = { kind: "tailorApproved", kept: [], file: "resume.pdf", at: at(30) } as const;
  const fileOf = (language: string, ...later: Parameters<typeof run>[0]) => {
    const approved = run([{ kind: "tailor", cv: 3, patches: [], at: at(28) }, approval, ...later]);
    const tailored = { ...TAILORED, language };
    const { feed } = applicationOf({ ...view([approved]), tailored }, WORDS, NOW);
    const card = feed.find((item) => item.kind === "cv");
    return card?.kind === "cv" ? card.file : undefined;
  };
  const pdf = { name: "resume.pdf", whose: "madePdf" };
  assert.deepEqual(fileOf("ar"), { name: "resume.docx", whose: "madeWord" });
  assert.deepEqual(fileOf("en"), pdf);
  const attached = { kind: "attached", field: "CV", file: "resume.pdf", at: at(31) } as const;
  assert.deepEqual(fileOf("ar", attached), pdf);
  const pack = { kind: "pack", file: "resume.pdf", answers: [], note: "", at: at(31) } as const;
  assert.deepEqual(fileOf("ar", pack), pdf);
});

void test("a new tailoring attempt retires the earlier instruction to correct the CV", () => {
  const failure = run([{ kind: "ended", reason: "excludedCv", at: at(27) }], "failed");
  const job = view([failure, proposal], { fillDue: false, status: "needsYou" });
  const shown = applicationOf(
    {
      ...job,
      tailored: TAILORED,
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

const ASK = { comments: [{ line: "Draws maps.", text: "Shorter" }], dropped: [1] };
const asked = run(
  [
    { kind: "tailor", cv: 3, patches: [], at: at(28) },
    { kind: "tailorAsked", ...ASK, at: at(30) },
  ],
  "ended",
  2,
);
const cards = (shown: ReturnType<typeof applicationOf>) =>
  shown.feed.filter((item) => item.kind === "cv");

void test("while the agent works on the person's comments the card waits on it, not on the person", () => {
  const job = view([asked, run([], "working", 3)], { fillDue: false, working: true });
  const shown = applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  assert.deepEqual(
    cards(shown).map((item) => item.kind === "cv" && item.revising),
    [true],
  );
});

void test("the card waits on the agent from the send on, before its turn is at work", () => {
  const job = view([asked], { fillDue: false, goingOn: true });
  const shown = applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  assert.deepEqual(
    cards(shown).map((item) => item.kind === "cv" && item.revising),
    [true],
  );
});

void test("changes that wait on the person do so while the turn that proposed them still closes", () => {
  const revised = run([{ kind: "tailor", cv: 3, patches: [], at: at(38) }], "ended", 3);
  const job = view([asked, revised], { fillDue: false, status: "needsYou", goingOn: true });
  const shown = applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW);
  assert.equal(shown.waiting, "cvChanges");
  assert.deepEqual(
    cards(shown).map((item) => item.kind === "cv" && item.revising),
    [undefined],
  );
});

void test("once that turn stopped, the changes on the card can be approved again", () => {
  const stopped = run([{ kind: "ended", reason: "stopped", at: at(35) }], "failed", 3);
  const job = view([asked, stopped], { fillDue: false, status: "needsYou" });
  const application = applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW);
  assert.equal(application.waiting, "cvChanges");
  const [shown] = cards(application);
  assert.ok(shown?.kind === "cv");
  assert.equal(shown.revising, undefined);
});

void test("the changes the agent proposed after the comments show on one card, in their own run", () => {
  const revised = run([{ kind: "tailor", cv: 3, patches: [], at: at(38) }], "ended", 3);
  const job = view([asked, revised], { fillDue: false, status: "needsYou" });
  const shown = applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW);
  assert.equal(shown.waiting, "cvChanges");
  assert.deepEqual(
    cards(shown).map((item) => item.at),
    [new Date(at(38))],
  );
  assert.equal(proposalOf(eventsOf(job)), 2);
});

void test("the comments show at their time as the person's, each with the line it is about", () => {
  const stopped = run([{ kind: "ended", reason: "stopped", at: at(35) }], "failed", 3);
  const job = view([asked, stopped], { fillDue: false, status: "needsYou" });
  const { feed } = applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW);
  const place = feed.findIndex((item) => item.kind === "person" && item.comments !== undefined);
  assert.deepEqual(feed[place], {
    kind: "person",
    at: new Date(at(30)),
    text: "Shorter",
    comments: ASK.comments,
  });
  assert.deepEqual(
    feed.slice(place - 1).map(({ kind }) => kind),
    ["cv", "person", "run", "ended"],
  );
});

const ended = (event: Parameters<typeof run>[0][number]) => run([event], "failed", 3);
const unansweredIn = (job: Parameters<typeof applicationOf>[0]) =>
  cards(applicationOf({ ...job, tailored: TAILORED }, WORDS, NOW)).map(
    (item) => item.kind === "cv" && item.unanswered,
  );

void test("a card whose comments have no answer names the button that sends them again", () => {
  const needsYou = { fillDue: false, status: "needsYou" } as const;
  const stopped = ended({ kind: "ended", reason: "byPerson", at: at(35) });
  assert.deepEqual(unansweredIn(view([asked, stopped], needsYou)), ["tryAgain"]);
  const cut = ended({ kind: "ended", reason: "stopped", cutOff: "person", at: at(35) });
  assert.deepEqual(unansweredIn(view([asked, cut], needsYou)), ["goOn"]);
  assert.deepEqual(unansweredIn({ ...view([asked], needsYou), leftOver: true }), ["goOn"]);
  assert.deepEqual(unansweredIn(view([asked], needsYou)), ["later"]);
  // The app went on after a start, and that run stopped at the question about its provider.
  const asks = run([{ kind: "provider", provider: "Example Gateway", at: at(50) }], "failed", 4);
  assert.deepEqual(unansweredIn(view([asked, cut, asks], needsYou)), ["later"]);
  assert.deepEqual(unansweredIn(view([asked, stopped, asks], needsYou)), ["later"]);
  // Nothing is owed before a comment, while the agent works on one, or once it proposed again.
  assert.deepEqual(unansweredIn(view([proposal], needsYou)), [undefined]);
  assert.deepEqual(unansweredIn({ ...view([asked], needsYou), goingOn: true }), [undefined]);
  const revised = run([{ kind: "tailor", cv: 3, patches: [], at: at(38) }], "ended", 3);
  assert.deepEqual(unansweredIn(view([asked, revised], needsYou)), [undefined]);
  assert.deepEqual(unansweredIn(view([asked, stopped], { ...needsYou, status: "archived" })), [
    undefined,
  ]);
});

void test("the card starts from the switches the app keeps once comments were sent", () => {
  assert.equal(turnedOff(view([proposal])), undefined);
  assert.deepEqual(turnedOff(view([asked])), [1]);
  const moved = run(
    [
      { kind: "tailor", cv: 3, patches: [], at: at(28) },
      { kind: "tailorAsked", ...ASK, offNow: [0, 2], at: at(30) },
    ],
    "ended",
    2,
  );
  assert.deepEqual(turnedOff(view([moved])), [0, 2]);
  const revised = run([{ kind: "tailor", cv: 3, patches: [], at: at(38) }], "ended", 3);
  assert.equal(turnedOff(view([moved, revised])), undefined);
  // Changes kept from a copy come with what was off there.
  const before = { fork: 9, off: [1] };
  const brought = { kind: "tailor", cv: 3, patches: [], brought: before, at: at(33) } as const;
  assert.deepEqual(turnedOff(view([moved, run([brought], "ended", 4)])), [1]);
});

void test("the card takes comments only while a turn could answer them", () => {
  assert.equal(workOnIn(view([proposal], { status: "needsYou" })), true);
  assert.equal(workOnIn(view([proposal], { status: "archived" })), false);
  const closed = view([proposal], { status: "needsYou" });
  const application = { ...closed.application, postingClosedAt: at(40) };
  assert.equal(workOnIn({ ...closed, application }), false);
});

const proposed = (second: number) =>
  ({ kind: "tailor", cv: 3, patches: [], at: at(second) }) as const;
const broughtAt = (second: number) => ({ ...proposed(second), brought: { fork: 2 } });

void test("a CV brought back starts its own review, whatever was brought back and given up before it", () => {
  const [first, second] = [
    proposalOf([proposed(28), broughtAt(30)]),
    proposalOf([proposed(28), broughtAt(34)]),
  ] as const;
  const answered = proposalOf([proposed(28), broughtAt(30), proposed(32)]);
  assert.equal(new Set([1, 2, 3, answered, first, second]).size, 6);
  assert.equal(answered, first + 1);
  // What was brought back last counts anew, whatever came before it.
  const both = [proposed(28), broughtAt(30), proposed(32), broughtAt(34)];
  assert.equal(proposalOf(both), second);
  assert.equal(proposalOf([...both, proposed(36)]), second + 1);
});

const draft = (minute: number) =>
  ({
    kind: "emailDraft",
    to: "jobs@kestrelmaps.example",
    subject: "Map editor",
    body: "Sample.",
    file: "resume.pdf",
    at: at(minute),
  }) as const;

void test("an email drafted for an earlier CV says that it is, and the one for the current CV doesn't", () => {
  const runs = [
    run([{ kind: "cvChoice", cv: 3, at: at(20) }, draft(21)], "ended", 2),
    run([{ kind: "cvChoice", cv: 3, at: at(30) }, draft(31)], "ended", 3),
  ];
  const { feed } = applicationOf(view(runs, { fillDue: false }), WORDS, NOW);
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "emailDraft" ? [item.earlier] : [])),
    [true, undefined],
  );
});

const pack = (minute: number) =>
  ({ kind: "pack", file: "resume.pdf", answers: [], note: "Sample.", at: at(minute) }) as const;

/** What each pack in the feed of `runs` says of being an earlier one. */
const packs = (runs: JobView["runs"]) =>
  applicationOf(view(runs, { fillDue: false }), WORDS, NOW).feed.flatMap((item) =>
    item.kind === "pack" ? [item.earlier] : [],
  );

void test("a pack prepared for an earlier CV says that it is, and the one for the current CV doesn't", () => {
  const first = run([{ kind: "cvChoice", cv: 3, at: at(20) }, pack(21)], "ended", 2);
  assert.deepEqual(packs([first]), [undefined]);
  // Another CV came back from a copy and was approved, which adds its own choice.
  const second = run([{ kind: "cvChoice", cv: 4, at: at(30) }, pack(31)], "ended", 3);
  assert.deepEqual(packs([first, second]), [true, undefined]);
});
