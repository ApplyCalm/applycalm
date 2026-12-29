import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { siteOf } from "../../../src/renderer/workspace/live-portal.ts";
import { at, view } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const HOST = "apply.workable.example";
const ask: FeedEvent = {
  kind: "site",
  address: `https://${HOST}/kestrel-maps/j/frontend-maps`,
  domain: HOST,
  at: at(20),
};
const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(22) };
const frame: FeedEvent = { ...ask, domain: "forms.example", framed: true, at: at(24) };
const ran = { id: 1, state: "ended" as const, startedAt: at(0), endedAt: at(25) };
const siteIn = (status: JobView["application"]["status"]) =>
  siteOf(view([{ ...ran, events: [ask, yes, frame] }], { status }));

void test("only an application at work waits on an answer about a frame of its form", () => {
  const site = { site: HOST, siteConfirmed: true };
  assert.deepEqual(siteIn("needsYou"), { ...site, waiting: "frameSite" });
  assert.deepEqual(siteIn("applied"), site);
});

/** What the feed shows of the cards about a site, by when the posting closed. */
const shown = (events: readonly FeedEvent[], postingClosedAt: string | null) => {
  const job = view([{ ...ran, events }]);
  const application = { ...job.application, postingClosedAt };
  const words = { newApplication: "New application", language: "en" } as const;
  const { feed, waiting } = applicationOf({ ...job, application }, words, new Date(at(30)));
  const cards = feed.flatMap((item) => (item.kind === "site" ? [item] : []));
  return { waiting, cards: cards.map(({ answer, closed }) => ({ answer, closed })) };
};

void test("a site card asks no more once its posting closed before the person applied", () => {
  const asks = { answer: undefined, closed: undefined };
  assert.deepEqual(shown([ask], null), { waiting: "site", cards: [asks] });
  const closed = { answer: undefined, closed: true };
  assert.deepEqual(shown([ask], at(26)), { waiting: undefined, cards: [closed] });
  assert.deepEqual(shown([ask, yes, frame], at(26)), {
    waiting: undefined,
    cards: [{ answer: "yes", closed: undefined }, closed],
  });
});
