// The address Your turn lists for an application, and what came of the person's yes to it. Made-up
// jobs and sites.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerIn, askedAddress } from "../../../src/renderer/turn/asked-address.ts";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { at, run, view } from "../workspace/fill-view.ts";

const HOST = "jobs.kestrel.example";
const ask = {
  kind: "site",
  address: `https://${HOST}/apply/7`,
  domain: HOST,
  linked: true,
  at: at(5),
} as const;
const JOB = { company: "Kestrel", sourceUrl: "https://kestrel.example/jobs/7" };
const asked = (events: readonly FeedEvent[], more: Partial<JobView> = {}) => {
  const one = view([run([...events])]);
  return askedAddress({ ...one, application: { ...one.application, ...JOB }, ...more });
};

void test("an address the chosen job led to is listed with what the yes names", () => {
  assert.deepEqual(asked([ask]), {
    kind: "site",
    domain: HOST,
    address: `https://${HOST}/apply/7`,
    at: at(5),
    doubts: [],
  });
});

void test("a job the agent found or suggested is none the person chose", () => {
  const found: FeedEvent = { kind: "step", step: "foundJob", at: at(1) };
  assert.deepEqual(asked([found, ask])?.doubts, ["found"]);
  assert.deepEqual(asked([ask], { suggestedAt: at(0) })?.doubts, ["found"]);
  // A copy of the application carries it over, as it has no step of the agent's search.
  assert.deepEqual(asked([{ kind: "forked", found: true, at: at(1) }, ask])?.doubts, ["found"]);
  assert.deepEqual(asked([{ kind: "forked", at: at(1) }, ask])?.doubts, []);
});

void test("a site whose yes was taken back, and an older card, say so", () => {
  assert.deepEqual(asked([{ ...ask, again: true }])?.doubts, ["takenBack"]);
  const { linked: _unknown, ...older } = ask;
  assert.deepEqual(asked([older])?.doubts, ["notKnown"]);
});

void test("a site the person refused in any earlier card says so when it comes back", () => {
  const no: FeedEvent = { kind: "siteAnswer", confirmed: false, at: at(6) };
  const yes: FeedEvent = { ...no, confirmed: true };
  const other = { ...ask, domain: "other.example", address: "https://other.example", at: at(8) };
  const back = { ...ask, at: at(9) };
  assert.deepEqual(asked([ask, no, back])?.doubts, ["refused"]);
  assert.deepEqual(asked([ask, no, other, yes, back])?.doubts, ["refused"], "not only the last");
  assert.deepEqual(asked([ask, no, { ...back, domain: `www.${HOST}` }])?.doubts, ["refused"]);
  assert.deepEqual(asked([ask, no, other])?.doubts, ["noName"], "another site was not refused");
  assert.deepEqual(asked([ask, yes, back])?.doubts, []);
});

void test("a job board the person fills themselves was not called another employer's site", () => {
  const no: FeedEvent = { kind: "siteAnswer", confirmed: false, at: at(6) };
  const back = { ...ask, at: at(9) };
  assert.deepEqual(asked([{ ...ask, board: true }, no, back])?.doubts, []);
  assert.deepEqual(asked([{ ...ask, framed: true }, no, back])?.doubts, []);
});

void test("a job board, a portal and a frame each keep a card of their own", () => {
  assert.equal(asked([{ ...ask, board: true }])?.kind, "board");
  assert.equal(asked([{ ...ask, portal: true }])?.kind, "portal");
  const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(6) };
  const frame: FeedEvent = { ...ask, domain: "forms.example", framed: true, at: at(8) };
  assert.equal(asked([ask, yes, frame])?.kind, "frame");
});

void test("an answered address is listed no more", () => {
  assert.equal(asked([ask, { kind: "siteAnswer", confirmed: true, at: at(6) }]), undefined);
  assert.equal(asked([]), undefined);
});

const came = (events: readonly FeedEvent[], confirmed = true) =>
  answerIn(view([run([...events])]), { domain: HOST, at: at(5), confirmed });

void test("a yes counts only when the application kept it for the address it was given to", () => {
  assert.equal(came([ask, { kind: "siteAnswer", confirmed: true, at: at(6) }]), "yes");
  assert.equal(came([ask, { kind: "siteAnswer", confirmed: false, at: at(6) }], false), "no");
  assert.equal(came([ask]), "none");
});

void test("an address that changed before the press is told, and never taken as confirmed", () => {
  const newer = { ...ask, domain: "other.example", address: "https://other.example", at: at(7) };
  assert.equal(came([ask, newer]), "changed");
  assert.equal(came([newer]), "changed");
  // Turned down on the phone, after which the agent asked about another one.
  const no: FeedEvent = { kind: "siteAnswer", confirmed: false, at: at(6) };
  assert.equal(came([ask, no, newer]), "changed");
  assert.equal(came([ask, no, newer], false), "no");
});

void test("an address answered elsewhere says so while no other one waits", () => {
  const no: FeedEvent = { kind: "siteAnswer", confirmed: false, at: at(6) };
  const newer = { ...ask, domain: "other.example", address: "https://other.example", at: at(7) };
  assert.equal(came([ask, no]), "already");
  assert.equal(came([ask, newer, { ...no, confirmed: true, at: at(8) }]), "already");
});
