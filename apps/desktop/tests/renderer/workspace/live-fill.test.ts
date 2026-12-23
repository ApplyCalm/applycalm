// The fill turn in the live Workspace (Questions 14): the fields the agent filled on one step row,
// who drives the tab, the agent's words when it handed the tab over, the ready card, and Hand back.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { drivingOf, fillsAgain } from "../../../src/renderer/workspace/live-fill.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { retryOffFor } from "../../../src/renderer/workspace/run-actions.ts";
import { approval, attached, at, filled, NOW, run, view, WORDS } from "./fill-view.ts";

const FILLING: readonly FeedEvent[] = [
  filled("First name", 3),
  filled("Last name", 4),
  filled("Email", 5),
  // The agent fixed a field it filled before, which the row names once.
  filled("First name", 6),
  attached,
  filled("Phone", 12),
];
const READY = "I filled the form and attached your CV. Read it, then press Submit.";
const NEXT = "I filled your name and email. Press Next, then Hand back.";
const handoff = (reason: "ready_to_submit" | "button_needs_human", message: string) =>
  ({ kind: "handoff", reason, message, at: at(30) }) as const;

const lineOf = (shown: ReturnType<typeof applicationOf>) =>
  shown.feed.findLast((item) => item.kind === "run");

void test("a fill turn at work drives the tab, and the fields it filled one after another share a row", () => {
  const shown = applicationOf(
    view([run(FILLING, "working")], { working: true, drives: true }),
    WORDS,
    NOW,
  );
  assert.deepEqual(
    [shown.agentDriving, shown.agentReads, shown.handBack],
    [true, undefined, undefined],
  );
  const line = lineOf(shown);
  assert.deepEqual(line?.kind === "run" && line.steps, [
    { at: new Date(at(3)), step: "filledFields", detail: "First name, Last name, Email" },
    { at: new Date(at(9)), step: "attachedCv", detail: "resume.pdf" },
    { at: new Date(at(12)), step: "filledFields", detail: "Phone" },
  ]);
});

void test("a form ready to submit shows the agent's words and the ready card, and waits as ready", () => {
  const events = [
    ...FILLING,
    filled("Why Kestrel?", 20, "other"),
    handoff("ready_to_submit", READY),
  ];
  const kept = view([run([approval], "ended", 0), run(events)], {
    fillDue: false,
    status: "ready",
    formPictures: [{ run: 1, handoff: 0 }],
  });
  const shown = applicationOf(kept, WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack, shown.status], ["ready", undefined, "ready"]);
  assert.deepEqual(shown.feed.slice(-2), [
    { kind: "agent", at: new Date(at(30)), text: { en: READY, ar: READY } },
    // Each field once: First name, Last name, Email, Phone and the free answer.
    {
      kind: "ready",
      at: new Date(at(30)),
      filled: 5,
      fromProfile: 4,
      fromSaved: 0,
      answered: 0,
      file: { name: "resume.pdf", whose: "madePdf" },
      // The picture the app kept of the form at run 1's first handoff, which the form waits on.
      picture: { run: 1, handoff: 0 },
      waits: true,
    },
  ]);
});

void test("a sign-in names the site the tab is on, beside the agent's words", () => {
  const message = "Sign in to see how to apply, then hand the tab back.";
  const event: FeedEvent = {
    kind: "handoff",
    reason: "login_required",
    message,
    site: "jobs.harbor.example",
    at: at(30),
  };
  const shown = applicationOf(view([run([event])], { fillDue: false }), WORDS, NOW);
  assert.deepEqual(shown.feed.slice(-2), [
    { kind: "agent", at: new Date(at(30)), text: { en: message, ar: message } },
    { kind: "signIn", at: new Date(at(30)), site: "jobs.harbor.example" },
  ]);
});

void test("a ready card shows the form as it was at its handoff, not as a later fill left it", () => {
  const later: readonly FeedEvent[] = [
    { kind: "attached", field: "Resume/CV", file: "resume-2.pdf", at: at(42) },
    filled("Salary", 44, "answered"),
  ];
  const runs = [
    run([approval], "ended", 3),
    run([...FILLING, handoff("ready_to_submit", READY)], "ended", 4),
    run(later, "ended", 5),
  ];
  const shown = applicationOf(view(runs, { formPictures: [{ run: 4, handoff: 0 }] }), WORDS, NOW);
  assert.deepEqual(
    shown.feed.filter((item) => item.kind === "ready"),
    [
      {
        kind: "ready",
        at: new Date(at(30)),
        filled: 4,
        fromProfile: 4,
        fromSaved: 0,
        answered: 0,
        file: { name: "resume.pdf", whose: "madePdf" },
        picture: { run: 4, handoff: 0 },
      },
    ],
  );
});

/** Whether the ready card of an application in `status` leads. */
const waitsIn = (status: JobView["application"]["status"]) => {
  const sent = view([run([...FILLING, handoff("ready_to_submit", READY)])], {
    fillDue: false,
    status,
  });
  const card = applicationOf(sent, WORDS, NOW).feed.find((item) => item.kind === "ready");
  return card?.kind === "ready" && card.waits;
};

void test("the ready card of an application that was sent leads no more, until it is worked on again", () => {
  assert.equal(waitsIn("applied"), undefined);
  assert.equal(waitsIn("interview"), undefined);
  assert.equal(waitsIn("ready"), true);
  assert.equal(waitsIn("inProgress"), true);
});

// Found by the council on #209: a held form's notes go when another form takes their line, which
// moves the events after them, and one run may hand the form over twice.
void test("each ready handoff of a run keeps its own picture, named by the handoffs before it", () => {
  const held: FeedEvent = { kind: "held", form: "f1", site: "kestrel.example", at: at(14) };
  const second: FeedEvent = {
    kind: "handoff",
    reason: "ready_to_submit",
    message: READY,
    at: at(34),
  };
  const events = [
    ...FILLING,
    held,
    handoff("ready_to_submit", READY),
    filled("Salary", 32),
    second,
  ];
  const kept = view([run(events)], {
    fillDue: false,
    status: "ready",
    formPictures: [
      { run: 1, handoff: 1 },
      { run: 1, handoff: 0 },
    ],
  });
  const ready = applicationOf(kept, WORDS, NOW).feed.filter((item) => item.kind === "ready");
  assert.deepEqual(
    ready.map((item) => item.kind === "ready" && [item.picture, item.waits]),
    [
      [{ run: 1, handoff: 0 }, undefined],
      [{ run: 1, handoff: 1 }, true],
    ],
  );
});

// Found by the gap review of 2026-12-13 (finding 16): fields of one name were one field on the
// card, and the card named whichever file the agent attached last.
void test("the ready card counts fields of one name apart, and names the approved CV the form holds", () => {
  const events: readonly FeedEvent[] = [
    { ...filled("School", 3), groups: ["Education"] },
    { ...filled("School", 4), groups: ["Education"], nth: 1 },
    { ...filled("Yes", 5, "saved"), groups: ["Do you need a visa to work in the UK?"] },
    { ...filled("Yes", 6, "other"), groups: ["Are you over 18?"] },
    attached,
    { kind: "attached", field: "Cover letter", file: "letter.pdf", at: at(10) },
    handoff("ready_to_submit", READY),
  ];
  const runs = [run([approval], "ended", 1), run(events, "ended", 2)];
  const shown = applicationOf(view(runs, { fillDue: false, status: "ready" }), WORDS, NOW);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ready",
    at: new Date(at(30)),
    filled: 4,
    fromProfile: 2,
    fromSaved: 1,
    answered: 0,
    file: { name: "resume.pdf", whose: "madePdf" },
    waits: true,
  });
});

void test("a CV attached before the person approved the CV again names no CV on the ready card", () => {
  const runs = [
    run([approval], "ended", 1),
    run([attached, filled("Email", 12)], "ended", 2),
    run([{ ...approval, at: at(20) }], "ended", 3),
    run([filled("Phone", 22), handoff("ready_to_submit", READY)], "ended", 4),
  ];
  const shown = applicationOf(view(runs, { fillDue: false, status: "ready" }), WORDS, NOW);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ready",
    at: new Date(at(30)),
    filled: 2,
    fromProfile: 2,
    fromSaved: 0,
    answered: 0,
    waits: true,
  });
});

// Found by the council on #214: a file put in the CV's field after it takes the CV's place there.
void test("a CV the agent then replaced in its field with another file names no CV on the ready card", () => {
  const letter: FeedEvent = {
    kind: "attached",
    field: "Resume/CV",
    file: "letter.pdf",
    at: at(10),
  };
  const events = [attached, letter, handoff("ready_to_submit", READY)];
  const runs = [run([approval], "ended", 1), run(events, "ended", 2)];
  const shown = applicationOf(view(runs, { fillDue: false, status: "ready" }), WORDS, NOW);
  const ready = shown.feed.at(-1);
  assert.equal(ready?.kind === "ready" && ready.file, undefined);
});

// A form that takes no Word file gets ApplyCalm's PDF of the same CV (ARCHITECTURE §7).
void test("the ready card names the CV file the form holds, and says whether it is the person's own or ApplyCalm's", () => {
  const own = "original/Rana Example CV.docx";
  const named = (...files: string[]) => {
    const put = files.map((file): FeedEvent => ({
      ...attached,
      kind: "attached",
      field: "CV",
      file,
    }));
    const events = [...put, handoff("ready_to_submit", READY)];
    const runs = [
      run([{ ...approval, kind: "tailorApproved", kept: [], file: own }]),
      run(events, "ended", 2),
    ];
    const shown = applicationOf(view(runs, { fillDue: false, status: "ready" }), WORDS, NOW);
    const ready = shown.feed.at(-1);
    return ready?.kind === "ready" ? ready.file : undefined;
  };
  assert.deepEqual(named(own), { name: "Rana Example CV.docx", whose: "own" });
  assert.deepEqual(named(own, "resume.pdf"), { name: "resume.pdf", whose: "madePdf" });
  assert.deepEqual(named(own, "resume.docx"), { name: "resume.docx", whose: "madeWord" });
  assert.equal(named(own, "letter.pdf"), undefined);
});

void test("a form ready to submit with no CV to attach still shows the ready card, naming no CV", () => {
  const events = [filled("First name", 3), filled("Email", 5), handoff("ready_to_submit", READY)];
  const shown = applicationOf(view([run(events)], { fillDue: false, status: "ready" }), WORDS, NOW);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ready",
    at: new Date(at(30)),
    filled: 2,
    fromProfile: 2,
    fromSaved: 0,
    answered: 0,
    waits: true,
  });
});

void test("after its handoff the person drives the tab, though the turn may still be ending", () => {
  const events = [...FILLING, handoff("ready_to_submit", READY)];
  const ending = view([run(events, "working")], { working: true, drives: true, fillDue: false });
  assert.equal(applicationOf(ending, WORDS, NOW).agentDriving, false);
});

// Found by the council on #115: a button the guard refused gives the person the tab before the
// agent's handoff, and the bar shows it at once.
void test("a form given back that waits in the line offers no second Hand back", () => {
  const events = [filled("First name", 3), handoff("button_needs_human", NEXT)];
  const left = view([run(events)]);
  assert.equal(drivingOf(left).handBack, true);
  const waits = drivingOf({ ...left, waitsInLine: true });
  assert.deepEqual(
    [waits.handBack, waits.waiting, waits.agentDriving],
    [undefined, undefined, false],
  );
});

void test("after a button the guard refused, the person drives the tab while the turn works", () => {
  const refused = view([run(FILLING, "working")], {
    working: true,
    drives: true,
    personsTab: true,
  });
  const shown = applicationOf(refused, WORDS, NOW);
  assert.deepEqual([shown.agentDriving, shown.agentReads], [false, undefined]);
});

void test("a form that goes on only after a button waits on the person, with Hand back", () => {
  const events = [filled("First name", 3), handoff("button_needs_human", NEXT)];
  const shown = applicationOf(view([run(events)], { status: "needsYou" }), WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack, shown.agentDriving], ["form", true, false]);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "agent",
    at: new Date(at(30)),
    text: { en: NEXT, ar: NEXT },
  });
});

void test("a job link's turn that asked the person to sign in waits on them, with Hand back", () => {
  const signIn = "Sign in on this job board, then press Hand back.";
  const handed = {
    kind: "handoff",
    reason: "login_required",
    message: signIn,
    at: at(30),
  } as const;
  const waits = view([run([handed])], { status: "needsYou", fillDue: false });
  const shown = applicationOf(waits, WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack, shown.agentDriving], ["page", true, false]);
  // Any other turn that is due, such as one that failed, has Try again and no Hand back.
  const failed = applicationOf(view([run([])], { fillDue: false }), WORDS, NOW);
  assert.deepEqual([failed.waiting, failed.handBack], [undefined, undefined]);
});

void test("a job link's turn that a Hand back started and that read nothing leaves Hand back to try once more", () => {
  const handed = {
    kind: "handoff",
    reason: "login_required",
    message: "Sign in on this job board, then press Hand back.",
    at: at(30),
  } as const;
  const words = { kind: "agent", text: "The board still asks for a sign-in.", at: at(40) } as const;
  const again = view([run([handed]), run([words])], { fillDue: false });
  const shown = applicationOf(again, WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack], ["page", true]);
  // One that failed has Try again, and one that is still at work has neither.
  const ended = { kind: "ended", reason: "stopped", at: at(41) } as const;
  const failed = applicationOf(view([run([handed]), run([ended])], { fillDue: false }), WORDS, NOW);
  assert.deepEqual([failed.waiting, failed.handBack], [undefined, undefined]);
  const working = applicationOf({ ...again, working: true }, WORDS, NOW);
  assert.deepEqual([working.waiting, working.handBack], [undefined, undefined]);
});

void test("an earlier failed run offers no Try again while the page waits for Hand back", () => {
  const failed = run([{ kind: "ended", reason: "stopped", at: at(20) }]);
  assert.equal(retryOffFor(view([failed], { fillDue: false })), false);
  const handed = {
    kind: "handoff",
    reason: "login_required",
    message: "Sign in on this job board, then press Hand back.",
    at: at(30),
  } as const;
  assert.equal(retryOffFor(view([failed, run([handed])], { fillDue: false })), true);
  // The turn that Hand back started failed, so its own end offers Try again.
  assert.equal(retryOffFor(view([failed, run([handed]), failed], { fillDue: false })), false);
});

void test("a sign-in turn that stopped or failed after it asked still waits for Hand back", () => {
  const asked = {
    kind: "handoff",
    reason: "login_required",
    message: "Sign in on this job board, then press Hand back.",
    at: at(30),
  } as const;
  for (const reason of ["byPerson", "otherApplication", "codexError"] as const) {
    const stopped = view([run([asked, { kind: "ended", reason, at: at(31) }])], { fillDue: false });
    const shown = applicationOf(stopped, WORDS, NOW);
    assert.deepEqual([shown.waiting, shown.handBack], ["page", true], reason);
    assert.equal(retryOffFor(stopped), true, reason);
  }
});

void test("a sign-in holds back no Try again once a later turn found no CV or asks about a provider", () => {
  const asked = {
    kind: "handoff",
    reason: "login_required",
    message: "Sign in on this job board, then press Hand back.",
    at: at(30),
  } as const;
  const later: readonly FeedEvent[] = [
    { kind: "noCv", at: at(50) },
    { kind: "provider", provider: "Kestrel gateway", at: at(50) },
  ];
  for (const event of later) {
    const wentOn = view([run([asked]), run([event])], { fillDue: false });
    const shown = applicationOf(wentOn, WORDS, NOW);
    assert.deepEqual([shown.waiting, shown.handBack], [undefined, undefined], event.kind);
    assert.equal(retryOffFor(wentOn), false, event.kind);
  }
});

void test("the person's Take control ends the turn with its note, and Hand back goes on", () => {
  const took: FeedEvent = { kind: "ended", reason: "tookControl", at: at(15) };
  const shown = applicationOf(view([run([filled("First name", 3), took])]), WORDS, NOW);
  assert.deepEqual([shown.waiting, shown.handBack], [undefined, true]);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ended",
    at: new Date(at(15)),
    reason: "tookControl",
  });
});

void test("a turn that reads, not fills, drives the tab only to read", () => {
  const reading = view([run([], "working")], { working: true, drives: false, fillDue: false });
  const shown = applicationOf(reading, WORDS, NOW);
  assert.deepEqual([shown.agentDriving, shown.agentReads, shown.handBack], [true, true, undefined]);
});

const HELD = { kind: "held", form: "f1", site: "jobs.kestrelmaps.example", at: at(20) } as const;
const heldEnd = (end: { readonly sent: boolean; readonly noAnswer?: true }) =>
  ({ kind: "heldEnded", form: "f1", at: at(25), ...end }) as const;
const left = [filled("First name", 3), HELD, handoff("button_needs_human", NEXT)];
const offers = (events: readonly FeedEvent[], shape: Parameters<typeof view>[1] = {}) =>
  fillsAgain(applicationOf(view([run(events)], shape), WORDS, NOW));

void test("Hand back fills a form again while none was sent", () => {
  assert.equal(offers(left, { heldOpen: ["f1"] }), true);
  assert.equal(offers([...left, heldEnd({ sent: false })]), true);
});

void test("Hand back is no way to fill a form again once one may have arrived", () => {
  const maybe = { kind: "maybeSent", site: HELD.site, at: at(25) } as const;
  assert.equal(offers([...left, heldEnd({ sent: true })]), false);
  assert.equal(offers([...left, heldEnd({ sent: false, noAnswer: true })]), false);
  assert.equal(offers([...left, maybe]), false);
});

void test("Hand back fills nothing at a sign-in, for a turn at work or for a form ready to submit", () => {
  const signIn: FeedEvent = {
    kind: "handoff",
    reason: "login_required",
    message: "Sign in, then hand the tab back.",
    site: "jobs.harbor.example",
    at: at(30),
  };
  const waits = applicationOf(view([run([signIn])], { fillDue: false }), WORDS, NOW);
  assert.deepEqual([waits.waiting, waits.handBack], ["page", true]);
  assert.equal(fillsAgain(waits), false);
  assert.equal(offers(left, { working: true, drives: true }), false);
  assert.equal(offers([handoff("ready_to_submit", READY)], { fillDue: false }), false);
});
