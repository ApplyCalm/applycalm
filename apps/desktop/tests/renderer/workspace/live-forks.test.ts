// A fork in the live Workspace (docs/T3_FEATURES.md §2): where its feed begins, what its CV card
// offers beside its approval, and what it waits for beside the other applications for its job.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Family } from "../../../src/shared/forks.ts";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { approval, at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const TAILORED = { language: "en", name: "Rana Example", headline: "Engineer", sections: [] };
const member = { company: "Kestrel Maps", cv: "Support", sent: null, status: "needsYou" } as const;
const ORIGIN = {
  ...member,
  id: "3",
  name: "Frontend Engineer, Maps",
  cameFrom: null,
  addedAt: at(0),
};
const FORK = {
  ...member,
  id: "7",
  name: "Frontend Engineer, Maps (2)",
  cameFrom: "3",
  addedAt: at(25),
};
const FAMILY: Family = { members: [ORIGIN, FORK], fork: true };
const TO_ORIGIN = { name: "Frontend Engineer, Maps", href: "#workspace/3" };

const STARTS: FeedEvent = { kind: "forked", at: at(0) };
const FIT: FeedEvent = { kind: "fit", cv: 2, reasons: [], at: at(0) };
const CHOICE: FeedEvent = { kind: "cvChoice", cv: 2, at: at(0) };
const TAILOR: FeedEvent = { kind: "tailor", cv: 2, patches: [], at: at(0) };

const forkOf = (events: readonly FeedEvent[], family: Partial<Family> = {}): JobView => ({
  ...view([run([STARTS, ...events])], { fillDue: false, status: "needsYou" }),
  tailored: TAILORED,
  family: { ...FAMILY, ...family },
});
const shown = (job: JobView) => applicationOf(job, WORDS, NOW);
const kinds = (job: JobView) => shown(job).feed.map(({ kind }) => kind);

void test("a fork's feed begins with the application it came from, and no message or run of an agent", () => {
  const { feed } = shown(forkOf([FIT, CHOICE, TAILOR]));
  assert.deepEqual(feed[0], { kind: "forked", at: new Date(at(0)), from: TO_ORIGIN });
  assert.deepEqual(kinds(forkOf([FIT, CHOICE, TAILOR])), ["forked", "fit", "cv"]);
});

void test("a fork whose first application was deleted names none", () => {
  const alone = forkOf([FIT], { members: [{ ...FORK, cameFrom: null }] });
  assert.deepEqual(shown(alone).feed[0], { kind: "forked", at: new Date(at(0)) });
});

void test("a run of the agent's after the fork's first shows its line as in any application", () => {
  const job = forkOf([FIT, CHOICE, TAILOR]);
  const later = run([{ kind: "step", step: "openedJob", at: at(20) }], "ended", 2);
  assert.deepEqual(kinds({ ...job, runs: [...job.runs, later] }), ["forked", "fit", "cv", "run"]);
});

const cardOf = (job: JobView) => shown(job).feed.find((item) => item.kind === "cv");
const forkIn = (job: JobView) => {
  const card = cardOf(job);
  return card?.kind === "cv" ? card.fork : undefined;
};

void test("the card of a fork's CV offers to take it back, with why not now, and another CV", () => {
  const events = [FIT, CHOICE, TAILOR];
  assert.deepEqual(forkIn(forkOf(events, { bringBack: { to: "3" }, chooseAnother: true })), {
    bringBack: { to: TO_ORIGIN },
    chooseAnother: true,
  });
  const refused = forkOf(events, { bringBack: { to: "3", refused: "form" } });
  assert.deepEqual(forkIn(refused), { bringBack: { to: TO_ORIGIN, refused: "form" } });
  assert.equal(forkIn(forkOf(events)), undefined);
});

void test("changes that came from a fork say which, also once that fork is deleted", () => {
  const events = [FIT, CHOICE, TAILOR];
  assert.deepEqual(forkIn(forkOf(events, { brought: { from: "3" } })), {
    brought: { from: TO_ORIGIN },
  });
  assert.deepEqual(forkIn(forkOf(events, { brought: { from: "9" } })), { brought: {} });
});

void test("the card says how the version of the other model stands", () => {
  for (const state of ["ready", "making", "waiting"] as const) {
    const job = forkOf([FIT, CHOICE, TAILOR], { compare: { with: "3", state } });
    assert.deepEqual(forkIn(job), { compare: { state, other: TO_ORIGIN } });
  }
  const plain = forkOf([FIT, CHOICE, TAILOR], {
    compare: { with: "3", state: "ready", plain: true },
  });
  assert.deepEqual(forkIn(plain), { compare: { state: "ready", other: TO_ORIGIN, plain: true } });
  assert.equal(forkIn(forkOf([FIT], { compare: { with: "3", state: "ready" } })), undefined);
});

const keptBy = (kept: string) =>
  forkIn(forkOf([FIT, CHOICE, TAILOR], { compare: { with: "3", state: "ready", kept } }))?.compare
    ?.kept;

void test("the card says whose version the person kept", () => {
  assert.equal(keptBy("7"), "here");
  assert.equal(keptBy("3"), "other");
});

void test("two versions that are the same offer the copy to delete, from either application", () => {
  const copy = { id: "7", role: FORK.name, company: "Kestrel Maps" };
  const same = { with: "3", state: "same" } as const;
  assert.deepEqual(forkIn(forkOf([FIT, CHOICE, TAILOR], { compare: same })), {
    compare: { state: "same", other: TO_ORIGIN, copy },
  });
  const members = [
    { ...ORIGIN, id: "7" },
    { ...FORK, id: "9", cameFrom: "7" },
  ];
  const first = forkOf([FIT, CHOICE, TAILOR], {
    members,
    fork: false,
    compare: { ...same, with: "9" },
  });
  assert.deepEqual(forkIn(first)?.compare?.copy, { ...copy, id: "9" });
});

void test("another CV asked for leaves the changes made for the first one out, and blames no entry", () => {
  const again = { ...forkOf([FIT, CHOICE, TAILOR, { ...FIT, at: at(9) }]), tailored: null };
  assert.deepEqual(kinds(again), ["forked", "fit", "fit"]);
  assert.equal(shown(again).waiting, "fit");
});

const HELD = { sent: [], form: true, key: "k" };
const OTHER_SENT = { sent: [{ id: "3", state: "sent" as const }], form: false, key: "k" };

void test("a fork waits for the person's yes to its form, and beside a sent one once its CV is approved", () => {
  const approved = [FIT, CHOICE, TAILOR, approval];
  assert.equal(shown(forkOf(approved, { notice: HELD })).waiting, "goAhead");
  assert.equal(shown(forkOf(approved, { notice: OTHER_SENT })).waiting, "goAhead");
  assert.equal(shown(forkOf([FIT, CHOICE, TAILOR], { notice: OTHER_SENT })).waiting, "cvChanges");
});

void test("a held form of an application waits while another for its job was sent", () => {
  const held: FeedEvent = { kind: "held", form: "4f0c", site: "apply.example", at: at(5) };
  const job = { ...forkOf([held], { notice: OTHER_SENT }), heldOpen: ["4f0c"] };
  const line = shown(job).feed.find((item) => item.kind === "held");
  assert.equal(line?.kind === "held" && line.otherSent, true);
  const told = { ...forkOf([held]), heldOpen: ["4f0c"] };
  const free = shown(told).feed.find((item) => item.kind === "held");
  assert.equal(free?.kind === "held" ? free.otherSent : "none", undefined);
});

void test("a copy goes by its own name, and the application it came from by the job's", () => {
  assert.equal(shown(forkOf([FIT])).role, FORK.name);
  const first = { ...ORIGIN, id: "7", name: "Maps, first try" };
  const family = { members: [first, { ...FORK, id: "9", cameFrom: "7" }], fork: false };
  assert.equal(shown(forkOf([FIT], family)).role, "Frontend Engineer, Maps");
});

void test("the feed of the first application says when a copy of it was made, and opens it", () => {
  const first = { ...ORIGIN, id: "7" };
  const copy = { ...FORK, id: "9", cameFrom: "7" };
  const turns = [
    run([{ kind: "step", step: "openedJob", at: at(20) }]),
    run([{ kind: "step", step: "openedJob", at: at(30) }], "ended", 2),
  ].map((turn, index) => ({ ...turn, startedAt: at(20 + index * 10) }));
  const job = view(turns, { fillDue: false });
  const { feed } = shown({ ...job, family: { members: [first, copy], fork: false } });
  const place = feed.findIndex((item) => item.kind === "copyMade");
  assert.deepEqual(feed[place], {
    kind: "copyMade",
    at: new Date(at(25)),
    to: { name: FORK.name, href: "#workspace/9" },
  });
  assert.deepEqual(
    [feed[place - 1]?.at, feed[place + 1]?.at],
    [new Date(at(20)), new Date(at(30))],
  );
});

void test("a CV that can't go back says whether the first one was sent for certain, once", () => {
  const events = [FIT, CHOICE, TAILOR];
  const bringBack = { to: "3", refused: "sent" as const };
  const refusedWhile = (sent: "sent" | "maybe", family: Partial<Family> = {}) =>
    forkIn(forkOf(events, { members: [{ ...ORIGIN, sent }, FORK], bringBack, ...family }))
      ?.bringBack;
  const to = { ...TO_ORIGIN };
  assert.deepEqual(refusedWhile("sent"), { to, refused: "sent" });
  assert.deepEqual(refusedWhile("maybe"), { to, refused: "maybeSent" });
  // The strip over the message box names it already.
  assert.deepEqual(refusedWhile("sent", { notice: OTHER_SENT }), {
    to,
    refused: "sent",
    told: true,
  });
});

void test("a held form says whether the other one was sent for certain", () => {
  const held: FeedEvent = { kind: "held", form: "4f0c", site: "apply.example", at: at(5) };
  const lineWhile = (state: "sent" | "maybe") => {
    const notice = { sent: [{ id: "3", state }], form: false, key: "k" };
    const job = { ...forkOf([held], { notice }), heldOpen: ["4f0c"] };
    const line = shown(job).feed.find((item) => item.kind === "held");
    return line?.kind === "held" ? line.maybeOther : "none";
  };
  assert.deepEqual([lineWhile("sent"), lineWhile("maybe")], [undefined, true]);
});
