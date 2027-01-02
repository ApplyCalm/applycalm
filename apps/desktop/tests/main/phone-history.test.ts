// The short history of an application on a phone. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { phoneHistory } from "../../src/main/phone-history.ts";
import type { FeedEvent } from "../../src/shared/job.ts";

const at = "2026-12-24T09:00:00.000Z";
const domain = "jobs.example.com";
const SITE = { kind: "site", address: `https://${domain}/7`, domain, at } as const;
const FILLED = { kind: "filled", field: "City", from: "profile", at } as const;
const WHY = "Why do you want to work with books?";
const QUESTION = { kind: "question", number: 1, question: WHY, draft: "", at } as const;

const seenOf = (events: readonly FeedEvent[]) => {
  const run = { id: 1, state: "ended", startedAt: at, endedAt: at, events } as const;
  const cvs = [{ id: "2", name: "Shops", language: "en", title: "Manager" }];
  return { runs: [run], cvs };
};
const pastOf = (...events: readonly FeedEvent[]) => phoneHistory(seenOf(events));

void test("each step is named with the site, the CV or the question it is about", () => {
  const past = pastOf(
    { kind: "step", step: "readJob", at },
    SITE,
    { kind: "siteAnswer", confirmed: true, at },
    { kind: "cvChoice", cv: 2, at },
    { ...QUESTION, saveable: true },
    { kind: "answer", number: 1, text: "I love them.", saved: false, at },
  );
  assert.deepEqual(past, [
    { what: "readJob", at },
    { what: "siteConfirmed", about: domain, at },
    { what: "choseCv", about: "Shops", at },
    { what: "answered", about: WHY, at },
  ]);
});

const PORTAL = { board: true, portal: true } as const;

const answered = (
  site: Partial<Pick<typeof PORTAL, "board" | "portal">> & { framed?: true },
  confirmed: boolean,
) => pastOf({ ...SITE, ...site }, { kind: "siteAnswer", confirmed, at }).map(({ what }) => what);

void test("an answer on a job board or a frame is named as such", () => {
  assert.deepEqual(answered({ board: true }, true), ["boardConfirmed"]);
  assert.deepEqual(answered({ board: true }, false), ["boardRefused"]);
  assert.deepEqual(answered(PORTAL, true), ["notPortal"]);
  // The words of a no to a job board hold for a portal too, and an older phone knows them.
  assert.deepEqual(answered(PORTAL, false), ["boardRefused"]);
  assert.deepEqual(answered({ framed: true }, true), ["framedConfirmed"]);
  assert.deepEqual(answered({ framed: true }, false), ["framedRefused"]);
  assert.deepEqual(answered({}, false), ["siteRefused"]);
});

void test("fields filled in a row are one step, and the last eight steps are sent", () => {
  const attached = { kind: "attached", field: "CV", file: "resume.pdf", at } as const;
  const names = pastOf(FILLED, FILLED, attached, FILLED).map(({ what }) => what);
  assert.deepEqual(names, ["filled", "attachedCv", "filled"]);
  const times = Array.from({ length: 12 }, (_, minute) =>
    new Date(Date.parse(at) + minute * 60_000).toISOString(),
  );
  const many = times.map((time, nth) => ({ ...(nth % 2 === 0 ? FILLED : attached), at: time }));
  assert.deepEqual(
    pastOf(...many).map((step) => step.at),
    times.slice(-8),
  );
});

void test("a step the agent took again at once is one step", () => {
  const opened = { kind: "step", step: "openedJob", at } as const;
  const past = pastOf(opened, opened, { kind: "step", step: "readJob", at }, opened);
  assert.deepEqual(
    past.map(({ what }) => what),
    ["openedJob", "readJob", "openedJob"],
  );
});

void test("nothing the person answered, filled in or approved is in it", () => {
  const past = pastOf(
    { ...FILLED, field: "Phone number" },
    { kind: "answer", number: 1, text: "A private answer", saved: true, at },
    { kind: "tailorAsked", comments: [{ line: "A line", text: "Shorter" }], dropped: [], at },
    { kind: "tailorApproved", kept: [0], file: "resume.pdf", at },
    { kind: "handoff", reason: "login_required", message: "Sign in.", at },
    { kind: "handoff", reason: "ready_to_submit", message: "Read it.", at },
  );
  assert.deepEqual(past, [
    { what: "filled", at },
    { what: "answered", at },
    { what: "askedCvChanges", at },
    { what: "savedCv", at },
    { what: "ready", at },
  ]);
});

const namesOf = (marked: string, ...events: readonly FeedEvent[]) =>
  phoneHistory(seenOf(events), marked).map(({ what }) => what);
const minute = (count: number) => new Date(Date.parse(at) + count * 60_000).toISOString();
const READY = { kind: "handoff", reason: "ready_to_submit", message: "Read it.", at } as const;

void test("an application whose page said that it arrived ends with that, and names the site", () => {
  const arrived = { kind: "applied", site: domain, from: "ready", at: minute(1) } as const;
  assert.deepEqual(pastOf(READY, arrived), [
    { what: "ready", at },
    { what: "arrived", about: domain, at: minute(1) },
  ]);
});

void test("what the person marked as applied stands where it happened, among the last eight", () => {
  const later = { kind: "step", step: "readJob", at: minute(2) } as const;
  assert.deepEqual(namesOf(minute(1), READY), ["ready", "markedApplied"]);
  assert.deepEqual(namesOf(minute(1), READY, later), ["ready", "markedApplied", "readJob"]);
  const steps = Array.from({ length: 4 }, () => [READY, { ...FILLED, at }]).flat();
  assert.equal(namesOf(minute(1), ...steps).length, 8);
  assert.equal(namesOf(minute(1), ...steps).at(-1), "markedApplied");
});
