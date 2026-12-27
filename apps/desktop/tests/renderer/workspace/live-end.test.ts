// A run's end in the feed, worded for the agent that ran it and the work still left (Next 338).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const used = (pi: boolean, account: string | null = null): FeedEvent => ({
  kind: "agentUsed",
  ...(pi ? { pi: true } : {}),
  account,
  accountName: null,
  model: pi ? "openai/sample" : null,
  effort: null,
  serviceTier: null,
  at: at(1),
});
const pictures: FeedEvent = { kind: "ended", reason: "picturesUnsupported", at: at(5) };
const stopped: FeedEvent = { kind: "ended", reason: "byPerson", at: at(30) };
const held: FeedEvent = { kind: "held", form: "4f0c", site: SITE, at: at(12) };
const letGo: FeedEvent = { kind: "heldLetGo", form: "4f0c", at: at(20) };
const LEFT = ["applied", "archived"] as const;

/** The reasons of the ends the feed of `source` shows. */
const endsOf = (source: JobView) =>
  applicationOf(source, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "ended" ? [item.reason] : [],
  );

/** Whether each end the feed of `source` shows keeps Try again off. */
const retriesOffOf = (source: JobView) =>
  applicationOf(source, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "ended" ? [item.retryOff === true] : [],
  );

void test("a picture failure names the agent that ran, not the one picked since", () => {
  const ranPi = view([run([used(true), pictures], "failed")]);
  assert.deepEqual(endsOf(ranPi), ["piPictures"]);
  const ranCodex = view([run([used(false), pictures], "failed")]);
  const pickedPi = { ...ranCodex, agent: { ...ranCodex.agent, pi: true as const } };
  assert.deepEqual(endsOf(pickedPi), ["picturesUnsupported"]);
});

void test("a job link's turn the person's Send it stopped says they sent the form", () => {
  const sent: FeedEvent = { kind: "ended", reason: "byPerson", sentForm: true, at: at(30) };
  assert.deepEqual(endsOf(view([run([used(false), sent])], { fillDue: false })), ["sentForm"]);
});

void test("a turn the person stopped by force says that the agent did not answer Stop", () => {
  const forced: FeedEvent = { kind: "ended", reason: "byPerson", forced: true, at: at(30) };
  assert.deepEqual(endsOf(view([run([used(false), forced])])), ["forced"]);
});

// A fill goes on after Send it, so a later Stop in its run is the person's own.
void test("a Stop after a Send it that stopped nothing stays the person's Stop", () => {
  const sentThenStopped = view([run([used(false), held, letGo, stopped])], { fillDue: false });
  assert.deepEqual(endsOf(sentThenStopped), ["byPerson"]);
});

void test("a refused page asks for no answer once the application left work", () => {
  const question: FeedEvent = {
    kind: "question",
    number: 1,
    question: "When can you start?",
    draft: "",
    saveable: true,
    at: at(10),
  };
  const refusal: FeedEvent = { kind: "ended", reason: "notPublic", at: at(15) };
  const runs = [run([question, refusal])];
  assert.deepEqual(endsOf(view(runs, { fillDue: false })), ["notPublicQuestion"]);
  for (const status of LEFT)
    assert.deepEqual(endsOf(view(runs, { fillDue: false, status })), ["notPublicSaved"], status);
});

void test("a CV with an excluded entry asks for its fix only while the work goes on", () => {
  const failed = run([used(false), { kind: "ended", reason: "excludedCv", at: at(27) }], "failed");
  const card = run([{ kind: "tailor", cv: 3, patches: [], at: at(28) }], "ended", 2);
  for (const [runs, end] of [
    [[failed], "excludedCv"],
    [[card], "excludedCvCard"],
  ] as const) {
    assert.deepEqual(endsOf(view(runs, { fillDue: false, status: "needsYou" })), [end]);
    for (const status of LEFT)
      assert.deepEqual(endsOf(view(runs, { fillDue: false, status })), ["excludedCvLeftWork"]);
    const working = view(runs, { fillDue: false });
    const closed = { ...working.application, postingClosedAt: at(35) };
    assert.deepEqual(endsOf({ ...working, application: closed }), ["excludedCvLeftWork"]);
  }
});

void test("a search OpenCode stopped for TinyFish offers Try again only once another agent is picked", () => {
  const tinyfish: FeedEvent = { kind: "ended", reason: "tinyfishKey", at: at(5) };
  const search = view([run([used(false), tinyfish], "failed")], { fillDue: false });
  const application = { ...search.application, sourceUrl: null };
  const codex = { ...search, application };
  assert.deepEqual(retriesOffOf(codex), [false]);
  const openCode = { ...codex, agent: { ...codex.agent, openCode: true as const } };
  assert.deepEqual(retriesOffOf(openCode), [true]);
});

void test("a provider's own tool that ended a run is named, whatever is picked since", () => {
  const ran: FeedEvent = {
    kind: "agentUsed",
    cli: "kiro",
    account: null,
    accountName: null,
    model: "kiro/one",
    effort: null,
    serviceTier: null,
    at: at(1),
  };
  const ends = (reason: "cliSignedOut" | "byPerson" | "cliFailed") =>
    applicationOf(
      view([run([ran, { kind: "ended", reason, at: at(5) }], "failed")]),
      WORDS,
      NOW,
    ).feed.flatMap((item) => (item.kind === "ended" ? [item.cli] : []));
  assert.deepEqual(ends("cliSignedOut"), ["kiro"]);
  assert.deepEqual(ends("cliFailed"), ["kiro"]);
  // A run that names no tool with such an end came from a later build.
  const unnamed: FeedEvent = { kind: "ended", reason: "cliFailed", at: at(5) };
  assert.deepEqual(endsOf(view([run([used(false), unnamed], "failed")])), ["laterBuild"]);
});

void test("a tool's failure says where it stopped, where the run kept it", () => {
  const ran: FeedEvent = {
    kind: "agentUsed",
    cli: "kiro",
    account: null,
    accountName: null,
    model: "kiro/one",
    effort: null,
    serviceTier: null,
    at: at(1),
  };
  const stepsOf = (end: FeedEvent) =>
    applicationOf(view([run([ran, end], "failed")]), WORDS, NOW).feed.flatMap((item) =>
      item.kind === "ended" ? [item.step] : [],
    );
  const failed = { kind: "ended", reason: "cliFailed", at: at(5) } as const;
  assert.deepEqual(stepsOf({ ...failed, step: "startup" }), ["startup"]);
  assert.deepEqual(stepsOf(failed), [undefined]);
});

void test("a run that ended for want of a CV says so until the person has one", () => {
  const none = view([run([used(false), { kind: "noCv", at: at(5) }])]);
  const cv = { id: "3", name: "Support", language: "en", title: "Support engineer" };
  assert.deepEqual(endsOf(none), ["noCv"]);
  assert.deepEqual(endsOf({ ...none, cvs: [cv] }), ["cvHere"]);
  const named = (cvs: JobView["cvs"]) =>
    applicationOf({ ...none, cvs }, WORDS, NOW).feed.flatMap((item) =>
      item.kind === "ended" ? [item.savedCv] : [],
    );
  assert.deepEqual(named([cv, { ...cv, id: "2", removed: true }]), ["Support"]);
  // With more than one saved, the words name none.
  assert.deepEqual(named([cv, { ...cv, id: "2", name: "Sales" }]), [undefined]);
  assert.deepEqual(endsOf({ ...none, cvs: [{ ...cv, removed: true }] }), ["noCv"]);
});

void test("an end that asks for a sign-in names the added Codex account that ran", () => {
  const signedOut: FeedEvent = { kind: "ended", reason: "signedOut", at: at(5) };
  const accountsOf = (account: string | null) =>
    applicationOf(
      view([run([used(false, account), signedOut], "failed")]),
      WORDS,
      NOW,
    ).feed.flatMap((item) => (item.kind === "ended" ? [item.account] : []));
  assert.deepEqual(accountsOf("codex-1a2b3c4d"), ["codex-1a2b3c4d"]);
  assert.deepEqual(accountsOf(null), [undefined]);
});

const cutOff: FeedEvent = { kind: "ended", reason: "stopped", cutOff: "agent", at: at(30) };

void test("a run the app closed on offers Continue, whichever agent ran it", () => {
  assert.deepEqual(endsOf(view([run([used(false), cutOff], "failed")])), ["cutOff"]);
  assert.deepEqual(endsOf(view([run([used(true), cutOff], "failed")])), ["cutOff"]);
});

void test("a run the app closed on asks for no press once a later run went on", () => {
  const runs = [run([used(false), cutOff], "failed"), run([used(false)], "working", 2)];
  assert.deepEqual(endsOf(view(runs, { working: true })), ["wentOn"]);
});

void test("a next step that never started before the app closed offers Continue at the feed's end", () => {
  const done = run([used(false)]);
  const wrote = [{ text: "I can start in May.", sentAt: at(45) }];
  const { feed } = applicationOf(view([done], { leftOver: true, wrote }), WORDS, NOW);
  assert.deepEqual(feed.at(-1), { kind: "ended", at: new Date(at(45)), reason: "notStarted" });
  assert.deepEqual(endsOf(view([done], { leftOver: true, working: true })), []);
  assert.deepEqual(endsOf(view([done])), []);
});

void test("a turn that asked for nothing ends the feed with the way on, while more is due", () => {
  const said: FeedEvent = { kind: "agent", text: "I opened the posting.", at: at(8) };
  const quiet = (shape: Parameters<typeof view>[1]) =>
    endsOf(view([run([used(false), said])], { fillDue: false, askedNothing: true, ...shape }));
  assert.deepEqual(quiet({}), ["askedNothing"]);
  for (const busy of [
    { working: true },
    { goingOn: true },
    { waitsInLine: true },
    { turnDue: false },
  ] as const)
    assert.deepEqual(quiet(busy), []);
  // One the app closed on before its next step says that, and nothing twice.
  assert.deepEqual(quiet({ leftOver: true }), ["notStarted"]);
});
