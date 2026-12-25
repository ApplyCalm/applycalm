// The site card asks the person whether the form's site is the employer's (PRD, Journey B step
// 2). It shows the address the fill opens, with no scheme.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const FORM =
  "https://apply.workable.example/kestrel-maps/j/frontend-maps?gh_jid=4012&src=board#apply";

void test("a site ask shows all of its address but the scheme, as the form opens with it", () => {
  const ask: FeedEvent = {
    kind: "site",
    address: FORM,
    domain: "apply.workable.example",
    at: at(20),
  };
  const card = applicationOf(view([run([ask])]), WORDS, NOW).feed.at(-1);
  assert.equal(
    card?.kind === "site" ? card.address : undefined,
    "apply.workable.example/kestrel-maps/j/frontend-maps?gh_jid=4012&src=board#apply",
  );
});

/** The site card the feed ends on once `event` came. */
const cardOf = (event: FeedEvent) => {
  const card = applicationOf(view([run([event])]), WORDS, NOW).feed.at(-1);
  return card?.kind === "site" ? card : undefined;
};

void test("a site ask about an Ashby form says so on its card, and any other says nothing", () => {
  const ask = {
    kind: "site",
    address: FORM,
    domain: "apply.workable.example",
    at: at(20),
  } as const;
  assert.equal(cardOf({ ...ask, ashby: true })?.ashby, true);
  assert.ok(cardOf(ask) !== undefined);
  assert.equal(cardOf(ask)?.ashby, undefined);
});

void test("a job board's ask is marked as a board's, waiting and answered", () => {
  const ask = {
    kind: "site",
    address: FORM,
    domain: "jobs.example",
    board: true,
    at: at(20),
  } as const;
  assert.equal(cardOf(ask)?.board, true);
  const answer: FeedEvent = { kind: "siteAnswer", confirmed: false, at: at(22) };
  const card = applicationOf(view([run([ask, answer])]), WORDS, NOW).feed.at(-1);
  assert.equal(card?.kind === "site" && card.board, true);
});

const PORTAL = {
  kind: "site",
  address: FORM,
  domain: "apply.workable.example",
  board: true,
  portal: true,
} as const;
const byHand: FeedEvent = { kind: "siteAnswer", confirmed: false, at: at(22) };

/** Each site card of `events`' feed: whether it is a portal's, and whether its answer can change. */
const portals = (events: readonly FeedEvent[], shape: Parameters<typeof view>[1] = {}) =>
  applicationOf(view([run(events)], shape), WORDS, NOW).feed.flatMap((item) =>
    item.kind === "site" ? [[item.portal, item.change]] : [],
  );

void test("a government portal's card is marked as one, and its answer can be taken back once given", () => {
  const asked = { ...PORTAL, at: at(20) };
  assert.deepEqual(portals([asked]), [[true, undefined]]);
  assert.deepEqual(portals([asked, byHand]), [[true, true]]);
  const yes: FeedEvent = { ...byHand, confirmed: true };
  assert.deepEqual(portals([asked, yes], { status: "ready" }), [[true, true]]);
});

void test("only the last answer about a portal can change", () => {
  const changed: FeedEvent[] = [
    { ...PORTAL, at: at(24) },
    { kind: "siteAnswer", confirmed: true, at: at(24) },
  ];
  assert.deepEqual(portals([{ ...PORTAL, at: at(20) }, byHand, ...changed]), [
    [true, undefined],
    [true, true],
  ]);
});

void test("the answer about a portal cannot change while the agent works, nor once applied", () => {
  const answered = [{ ...PORTAL, at: at(20) }, byHand];
  assert.deepEqual(portals(answered, { working: true }), [[true, undefined]]);
  assert.deepEqual(portals(answered, { goingOn: true }), [[true, undefined]]);
  assert.deepEqual(portals(answered, { status: "applied" }), [[true, undefined]]);
});

/** What the header and the row in the list say of `events`, on a form the app keeps as a board's. */
const facts = (...events: readonly FeedEvent[]) => {
  const live = view([run(events)], { fillDue: false });
  const kept = { ...live, application: { ...live.application, route: "board" as const } };
  const { route, site, siteConfirmed, waiting } = applicationOf(kept, WORDS, NOW);
  return { route, site, siteConfirmed, waiting };
};

void test("a portal is named as one, with no site to confirm, until the person says that it is none", () => {
  const asked = { ...PORTAL, at: at(20) };
  const portal = { route: "portal", site: undefined, siteConfirmed: false };
  assert.deepEqual(facts(asked), { ...portal, waiting: "portal" });
  assert.deepEqual(facts(asked, byHand), { ...portal, waiting: undefined });
  const none: FeedEvent = { ...byHand, confirmed: true };
  const site = { route: "board", site: PORTAL.domain, siteConfirmed: true, waiting: undefined };
  assert.deepEqual(facts(asked, none), site);
  const { portal: _portal, ...board } = asked;
  const card = { route: "board", site: PORTAL.domain, siteConfirmed: false, waiting: "site" };
  assert.deepEqual(facts(asked, none, board), card);
});

void test("a frame's card on a portal's page still waits as a second site", () => {
  const frame = { kind: "site", address: FORM, domain: "forms.example", framed: true } as const;
  const { route, waiting } = facts({ ...PORTAL, at: at(20) }, byHand, { ...frame, at: at(24) });
  assert.deepEqual([route, waiting], ["portal", "frameSite"]);
});

void test("an answer about a job board offers no change", () => {
  const { portal: _portal, ...board } = PORTAL;
  assert.deepEqual(portals([{ ...board, at: at(20) }, byHand]), [[undefined, undefined]]);
});

const READY: FeedEvent = {
  kind: "handoff",
  reason: "ready_to_submit",
  message: "Read it, then submit it.",
  at: at(16),
};
const ASKED: FeedEvent = {
  kind: "question",
  number: 1,
  question: "Which forklift can you drive?",
  draft: "",
  saveable: true,
  at: at(18),
};

void test("a portal taken by hand leaves no earlier form and no earlier question waiting", () => {
  const events = [READY, ASKED, { ...PORTAL, at: at(20) }, byHand];
  const pack: FeedEvent = { kind: "pack", file: "resume.pdf", answers: [], note: "", at: at(30) };
  const shape = { status: "ready", fillDue: false } as const;
  const { feed, waiting, handBack } = applicationOf(
    view([run([...events, pack])], shape),
    WORDS,
    NOW,
  );
  assert.deepEqual([waiting, handBack], ["ready", undefined]);
  const ready = feed.find((item) => item.kind === "ready");
  assert.equal(ready?.kind === "ready" && ready.waits, undefined);
  const question = feed.find((item) => item.kind === "question");
  assert.equal(question?.kind === "question" && question.closed, true);
});

void test("the questions of a site the person says is no portal wait on them again", () => {
  const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(22) };
  const events = [ASKED, { ...PORTAL, at: at(20) }, yes];
  const { feed, waiting } = applicationOf(view([run(events)], { fillDue: false }), WORDS, NOW);
  assert.equal(waiting, "question");
  const question = feed.find((item) => item.kind === "question");
  assert.equal(question?.kind === "question" ? question.closed : null, undefined);
});

void test("a frame's card waits first after the rest of the form was handed over as ready", () => {
  const card = { kind: "site", address: FORM, domain: "forms.example" } as const;
  const message = "The rest is filled.";
  const events: FeedEvent[] = [
    { ...card, at: at(16) },
    { kind: "siteAnswer", confirmed: true, at: at(18) },
    { ...card, framed: true, at: at(20) },
    { kind: "handoff", reason: "ready_to_submit", message, at: at(22) },
  ];
  const waiting = view([run(events)], { fillDue: false, status: "needsYou" });
  assert.equal(applicationOf(waiting, WORDS, NOW).waiting, "frameSite");
});
