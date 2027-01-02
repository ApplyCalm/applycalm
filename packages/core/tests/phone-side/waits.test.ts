import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appliedNow,
  formReady,
  heldOn,
  inPage,
  leadsOn,
  mainInPage,
  marksApplied,
  maySent,
  looksOnly,
  onComputerOnly,
  quiet,
  revising,
  sendsAgain,
  settles,
  stopped,
  waitsNow,
  wentOut,
  workOf,
} from "../../src/phone-side/waits.ts";
import { ANSWERED, JOB } from "./open-here.ts";

const FREE = { ...ANSWERED, waits: null, busy: false, turn: null, ended: null, retry: null };
const ended = { reason: "stopped" };
const retry = { searchModel: null };
const maybeSent = { site: "jobs.example" };

void test("an application that was sent says so, also where the agent stopped before", () => {
  assert.equal(appliedNow(FREE), false);
  assert.equal(appliedNow({ ...FREE, applied: true }), true);
  assert.equal(appliedNow({ ...FREE, applied: true, ended }), true);
  // The person can start the agent on it again, and something of it can wait.
  assert.equal(appliedNow({ ...FREE, applied: true, busy: true }), false);
  assert.equal(appliedNow({ ...FREE, applied: true, waits: "form" }), false);
});

void test("a stop shows once the agent is at rest, and with its Try again", () => {
  assert.equal(stopped(FREE), false);
  assert.equal(stopped({ ...FREE, ended }), true);
  assert.equal(stopped({ ...FREE, retry }), true);
  assert.equal(stopped({ ...FREE, ended, busy: true }), false);
});

void test("what the phone has no card for is left to the computer", () => {
  assert.equal(onComputerOnly(JOB), false);
  assert.equal(onComputerOnly({ ...FREE, waits: "ready" }), false);
  assert.equal(onComputerOnly({ ...FREE, waits: "failed", ended, retry }), false);
  for (const waits of ["failed", "agent", "form", "helper", "approval"] as const)
    assert.equal(onComputerOnly({ ...FREE, waits, ended }), true, waits);
  const none = { reasons: [], strengths: [], gaps: [], cvs: [] };
  const fit = { proposed: "2", language: "en", ...none };
  assert.equal(onComputerOnly({ ...FREE, waits: "fit", fit }), false);
  const cvChanges = { revision: "a", language: "en", sections: [], off: [] };
  assert.equal(onComputerOnly({ ...FREE, waits: "cvChanges", cvChanges }), false);
});

void test("a form is for the page on the phone while it has one, and for the computer without", () => {
  for (const waits of ["ready", "form"] as const) {
    const job = { ...FREE, waits };
    assert.deepEqual([inPage(job, true), inPage(job, false)], [waits, undefined]);
  }
  const form = { ...FREE, waits: "form", busy: true, turn: 4 } as const;
  assert.deepEqual([onComputerOnly(form, true), workOf(form, true)], [false, "working"]);
  assert.deepEqual([onComputerOnly(form, false), workOf(form, false)], [true, "onComputer"]);
  assert.equal(inPage({ ...FREE, waits: "question" }, true), undefined);
});

void test("a pack that is ready is no form to read and send, on the page here too", () => {
  const form = { ...FREE, waits: "ready" } as const;
  const pack = { ...form, made: "pack" } as const;
  assert.deepEqual([formReady(form), formReady(pack)], [true, false]);
  assert.deepEqual([inPage(form, true), inPage(pack, true)], ["ready", "pack"]);
  assert.deepEqual([onComputerOnly(pack), quiet(pack)], [false, false]);
});

void test("a form is not left to the computer while nobody said which pages are open", () => {
  const form = { ...FREE, waits: "form", busy: true, turn: 4 } as const;
  assert.equal(inPage(form, "unknown"), undefined);
  assert.deepEqual([onComputerOnly(form, "unknown"), workOf(form, "unknown")], [false, "working"]);
  assert.equal(onComputerOnly({ ...form, onComputer: true }, "unknown"), true);
});

void test("a form no phone may touch is for the computer, also one that is ready", () => {
  const locked = { ...FREE, waits: "form", onComputer: true } as const;
  assert.deepEqual([inPage(locked, true), onComputerOnly(locked, true)], [undefined, true]);
  // The line of a ready form names the computer itself.
  const ready = { ...locked, waits: "ready" } as const;
  assert.deepEqual([inPage(ready, true), onComputerOnly(ready, true)], [undefined, false]);
});

void test("Open the page is the main button of its card, unless another card has one", () => {
  const form = { ...FREE, waits: "form" } as const;
  assert.equal(mainInPage(form), true);
  assert.equal(mainInPage({ ...form, retry }), false);
  assert.equal(mainInPage({ ...form, questions: JOB.questions }), false);
});

void test("a page only the computer can use is still there to look at", () => {
  for (const waits of ["ready", "form"] as const) {
    const locked = { ...FREE, waits, onComputer: true } as const;
    assert.deepEqual([looksOnly(locked, true), looksOnly(locked, false)], [true, false]);
    assert.equal(looksOnly({ ...FREE, waits }, true), false);
  }
  const form = { ...FREE, waits: "form", onComputer: true, turn: 4 } as const;
  // While the agent's turn waits, its own card says to go on at the computer.
  assert.equal(looksOnly({ ...form, busy: true }, true), false);
  assert.equal(looksOnly({ ...form, waits: "question" }, true), false);
});

void test("an email that is ready has no form in a page, whichever page is open", () => {
  const form = { ...FREE, waits: "ready" } as const;
  const email = { ...form, made: "email", onComputer: true } as const;
  assert.deepEqual([formReady(form), formReady(email), formReady(FREE)], [true, false, false]);
  assert.deepEqual([looksOnly(email, true), onComputerOnly(email, true)], [false, false]);
  assert.equal(inPage({ ...form, made: "email" }, true), undefined);
});

void test("a form that waits for Send it is for the page, and for the computer without one", () => {
  const held = { form: "a", site: "jobs.example", tab: 5, ready: true };
  const waiting = { ...FREE, waits: "form", forms: [held] } as const;
  assert.deepEqual([inPage(waiting, true), onComputerOnly(waiting, true)], ["held", false]);
  assert.deepEqual([inPage(waiting, false), onComputerOnly(waiting, false)], [undefined, true]);
  assert.equal(inPage({ ...waiting, onComputer: true }, true), undefined);
  const later = { ...waiting, forms: [held, { ...held, form: "b" }, { ...held, tab: 6 }] };
  assert.deepEqual([heldOn(later, 5)?.form, heldOn(later, 7)], ["b", undefined]);
  assert.deepEqual([heldOn(undefined, 5), heldOn(waiting, undefined)], [undefined, undefined]);
  // The job still names a form for a moment after it went out.
  assert.deepEqual([heldOn(later, 5, "b"), heldOn(later, 5, "a")?.form], [undefined, "b"]);
  assert.equal(inPage({ ...FREE, waits: "form", forms: [] }, true), "form");
});

void test("a form that Send it let go waits for nobody, though its site has not answered yet", () => {
  const held = { form: "a", site: "jobs.example", tab: 5, ready: true };
  const gone = { ...held, ready: false, letGo: true } as const;
  const job = { ...FREE, waits: "form", forms: [gone] } as const;
  assert.deepEqual([heldOn(job, 5), inPage(job, true)], [undefined, "form"]);
  assert.deepEqual([wentOut(job, 5), wentOut(job, 6), wentOut(undefined, 5)], [true, false, false]);
  assert.equal(maySent({ ...job, maybeSent }, true), "alone");
  // A newer form of the same page waits again.
  const newer = { ...job, forms: [gone, { ...held, form: "b" }] };
  assert.deepEqual([heldOn(newer, 5)?.form, wentOut(newer, 5)], ["b", false]);
  assert.equal(wentOut({ ...FREE, maybeSent }, 5), true);
});

void test("a stop is over once the next turn waits in the line", () => {
  const inLine = { ...FREE, ended, busy: true, inLine: true } as const;
  for (const waits of ["failed", "agent"] as const) {
    const job = { ...inLine, waits };
    assert.deepEqual([waitsNow(job), stopped(job), onComputerOnly(job)], [null, false, false]);
  }
  const form = { ...inLine, waits: "form" } as const;
  assert.deepEqual([waitsNow(form), onComputerOnly(form)], ["form", true]);
});

void test("the agent works on the comments only once its turn runs", () => {
  const cvChanges = { revision: "a", language: "en", sections: [], off: [] };
  const job = { ...FREE, waits: "cvChanges", busy: true } as const;
  const asked = { ...job, cvChanges: { ...cvChanges, asked: true } } as const;
  assert.equal(revising(asked), true);
  assert.equal(waitsNow(asked), null);
  assert.equal(waitsNow({ ...asked, waits: "question" }), "question");
  for (const other of [
    { ...job, cvChanges },
    { ...asked, busy: false },
    { ...asked, inLine: true },
  ] as const)
    assert.deepEqual([revising(other), waitsNow(other)], [false, "cvChanges"]);
});

void test("a request only the computer answers comes before the agent's work on the comments", () => {
  const cvChanges = { revision: "a", language: "en", sections: [], off: [], asked: true } as const;
  const job = { ...FREE, waits: "cvChanges", busy: true, turn: 4, cvChanges } as const;
  assert.deepEqual([onComputerOnly(job), workOf(job)], [false, "revising"]);
  const asks = { ...job, waits: "approval", onComputer: true } as const;
  assert.deepEqual(
    [waitsNow(asks), onComputerOnly(asks), workOf(asks)],
    ["approval", true, "onComputer"],
  );
  // The changes stay the agent's, so nobody approves them meanwhile.
  assert.equal(revising(asks), true);
  // An earlier question about the form keeps its card beside the request.
  const { questions } = JOB;
  assert.equal(onComputerOnly({ ...asks, waits: "question", questions }), true);
  assert.equal(onComputerOnly({ ...asks, waits: "ready" }), false);
});

void test("the agent works on while a helper of it asks for something at the computer", () => {
  const job = { ...FREE, waits: "helper", onComputer: true, busy: true, turn: 4 } as const;
  assert.deepEqual([onComputerOnly(job), workOf(job)], [true, "working"]);
  const cvChanges = { revision: "a", language: "en", sections: [], off: [], asked: true } as const;
  assert.deepEqual(
    [onComputerOnly({ ...job, cvChanges }), workOf({ ...job, cvChanges })],
    [true, "revising"],
  );
});

void test("the agent at work is about to start until it has a turn", () => {
  const job = { ...FREE, busy: true };
  assert.deepEqual([workOf(job), workOf({ ...job, turn: 4 })], ["starting", "working"]);
});

void test("Try again sends the comments again only while it shows and none was answered", () => {
  const cvChanges = { revision: "a", language: "en", sections: [], off: [] };
  const asked = { ...cvChanges, asked: true } as const;
  const job = { ...FREE, waits: "cvChanges", ended, retry, cvChanges: asked } as const;
  assert.equal(sendsAgain(job), true);
  assert.equal(sendsAgain({ ...job, ended: null }), true);
  for (const change of [{ cvChanges }, { retry: null }, { busy: true, inLine: true }] as const)
    assert.equal(sendsAgain({ ...job, ...change }), false);
});

void test("an application is quiet when nothing waits, runs or has stopped", () => {
  assert.equal(quiet(FREE), true);
  assert.equal(quiet(JOB), false);
  for (const change of [{ waits: "form" }, { busy: true }, { ended }, { settling: true }] as const)
    assert.equal(quiet({ ...FREE, ...change }), false);
});

void test("the next application comes once this one waits for nothing, its Continue among it", () => {
  assert.equal(leadsOn(FREE), true);
  // The agent works on it, and the person's own Stop leaves nothing to do.
  assert.equal(leadsOn({ ...FREE, busy: true, turn: 4 }), true);
  assert.equal(leadsOn({ ...FREE, ended: { reason: "byPerson" }, retry }), true);
  // The agent works on the form again, so nobody can say yet what became of it.
  assert.equal(leadsOn({ ...FREE, maybeSent, busy: true, turn: 4 }), true);
  for (const change of [
    { waits: "question" },
    { waits: "next", retry },
    // Its next step stands since a moment ago, so the computer does not tell of it yet.
    { retry },
    { settling: true },
    // Whether the form they sent arrived is still theirs to say.
    { maybeSent },
    { maybeSent, busy: true, inLine: true },
  ] as const)
    assert.equal(leadsOn({ ...FREE, ...change }), false);
});

void test("a next step that nothing started has its Continue, or waits for the computer without", () => {
  const next = { ...FREE, waits: "next" } as const;
  assert.deepEqual([quiet({ ...next, retry }), onComputerOnly({ ...next, retry })], [false, false]);
  assert.equal(stopped({ ...next, retry }), true);
  assert.deepEqual([quiet(next), onComputerOnly(next)], [false, true]);
});

void test("a form that may have arrived can be marked as applied, whatever it was handed over for", () => {
  const form = { ...FREE, waits: "form", maybeSent } as const;
  // The site wanted a code, and the person sent the form after it.
  for (const hasPage of [true, false]) {
    assert.deepEqual([marksApplied(form, hasPage), maySent(form, hasPage)], [true, "alone"]);
    const { maybeSent: _sent, ...before } = form;
    assert.deepEqual([marksApplied(before, hasPage), maySent(before, hasPage)], [false, undefined]);
  }
  assert.equal(quiet({ ...FREE, maybeSent }), false);
  // What only the computer answers keeps its own card, and so does a form that waits for Send it.
  assert.equal(maySent({ ...form, waits: "approval", onComputer: true }, true), "beside");
  const held = { form: "a", site: "jobs.example", tab: 5, ready: true };
  assert.equal(maySent({ ...form, forms: [held] }, true), "beside");
  // The agent works on the form again, so nobody knows yet what became of it.
  assert.equal(marksApplied({ ...form, busy: true, turn: 4 }, true), false);
  assert.equal(marksApplied({ ...form, busy: true, inLine: true }, true), true);
});

void test("a form that is ready can be marked as applied, but not while one waits for Send it", () => {
  const ready = { ...FREE, waits: "ready" } as const;
  assert.deepEqual([marksApplied(ready, true), marksApplied(ready, false)], [true, true]);
  const held = { form: "a", site: "jobs.example", tab: 5, ready: true };
  assert.equal(marksApplied({ ...ready, forms: [held] }, true), false);
  assert.equal(marksApplied(FREE, true), false);
});

void test("one that says nothing yet, as its next step may still start, settles", () => {
  const settling = { ...FREE, settling: true } as const;
  assert.equal(settles(settling), true);
  assert.equal(settles(FREE), false);
  // Something else shows then, so nothing has to say that it settles.
  for (const change of [{ waits: "form" }, { busy: true }, { ended }, { maybeSent }] as const)
    assert.equal(settles({ ...settling, ...change }), false);
});
