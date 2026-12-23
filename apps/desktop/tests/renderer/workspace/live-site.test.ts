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
