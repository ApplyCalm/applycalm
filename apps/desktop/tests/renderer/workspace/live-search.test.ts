// The feed of an application the person started from a company and role (ARCHITECTURE §5, step
// 2): their words are their one line, the page a search found is the agent's step, and a search
// with no page says why.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobRun, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const SENT = "Kestrel Maps, frontend engineer";
const SHOWN = "kestrelmaps.example/careers/frontend-maps";
/** The application as the main process shows it, with the person's words and `link`. */
const named = (runs: readonly JobRun[], link: string | null, working = false): JobView => {
  const shown = view(runs, { working, fillDue: false });
  return {
    ...shown,
    application: { ...shown.application, company: null, role: null, route: null, sourceUrl: link },
    messages: [{ text: SENT, sentAt: at(0), pictures: [] }],
  };
};

void test("words that started a run stay the person's one line, and the page a search found is the agent's step", () => {
  const found: FeedEvent = { kind: "step", step: "foundJob", detail: SHOWN, at: at(8) };
  const opened: FeedEvent = { kind: "step", step: "openedJob", detail: SHOWN, at: at(12) };
  const searched: JobRun = { ...run([found]), startedAt: at(1), endedAt: at(9) };
  const reading: JobRun = { ...run([opened], "working"), startedAt: at(10) };
  // The application's link is the one the search found, which the person never sent.
  const shown = applicationOf(named([searched, reading], `https://${SHOWN}`, true), WORDS, NOW);
  assert.deepEqual(
    shown.feed.filter((item) => item.kind === "person"),
    [{ kind: "person", at: new Date(at(0)), text: SENT }],
  );
  assert.deepEqual(shown.feed[1], {
    kind: "run",
    at: new Date(at(1)),
    seconds: 8,
    steps: [{ at: new Date(at(8)), step: "foundJob", detail: SHOWN }],
  });
});

void test("a search that found no page, or listed none, ends its run saying which", () => {
  for (const reason of ["noPage", "noResults"] as const) {
    const ended: FeedEvent = { kind: "ended", reason, at: at(9) };
    const shown = applicationOf(named([run([ended], "failed")], null), WORDS, NOW);
    assert.deepEqual(shown.feed.at(-1), { kind: "ended", at: new Date(at(9)), reason });
    assert.equal(shown.feed.filter((item) => item.kind === "person").length, 1);
  }
});

void test("the words come first though their search started in the same instant, found or not", () => {
  const found: FeedEvent = { kind: "step", step: "foundJob", detail: SHOWN, at: at(0) };
  const ended: FeedEvent = { kind: "ended", reason: "noPage", at: at(0) };
  const first = { kind: "person", at: new Date(at(0)), text: SENT };
  assert.deepEqual(
    applicationOf(named([run([found])], `https://${SHOWN}`), WORDS, NOW).feed[0],
    first,
  );
  const none = applicationOf(named([run([ended], "failed")], null), WORDS, NOW).feed;
  assert.deepEqual(none[0], first);
  assert.equal(none.filter((item) => item.kind === "person").length, 1);
});
