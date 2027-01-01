// The latest messages of a handover brief, by how far the application is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepMessage } from "@applycalm/core/messages";
import { addRunEvent, askSite, endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import type { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { clearWords } from "../src/message-clear.ts";
import { recentWords } from "../src/recent-words.ts";
import { inFolder, run } from "./folder.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const APP = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
  status: "in_progress" as const,
};
const JOB = {
  company: "Harbor Grid",
  role: "Staff UI Engineer",
  description: "Build accessible dispatch dashboards for harbor crews.",
  language: "en",
};
const ROUTE = {
  kind: "employer_site" as const,
  url: "https://careers.harborgrid.example/apply/42",
  evidence: "The apply link leads here.",
};
const SITE = "careers.harborgrid.example";

/** Runs `work` in the workspace of `folder` on a clock that only `work` moves. */
const onClock = <A, E>(folder: string, work: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(Layer.merge(storageLayer(folder), TestClock.layer()), work);

void test("an application that is not ready keeps the agent's words from before any site was confirmed", () =>
  inFolder(async (folder) => {
    const [signIn, asks, after, later] = [
      "The page needs a sign-in.",
      "I ask whether this is their site.",
      "The CV you chose names the dispatch rebuild.",
      "Your notice period is on the form.",
    ];
    const person = "Please mention my accessibility work.";
    const work = Effect.gen(function* () {
      const application = yield* addApplication(APP);
      // The page did not open, so this turn kept no step.
      const early = yield* startRun(application, "codex");
      yield* addRunEvent(early, { kind: "agent", text: signIn });
      yield* TestClock.setTime(1000);
      yield* keepMessage(application, person);
      yield* TestClock.setTime(2000);
      yield* endRun(early, "ended");
      const first = yield* startRun(application, "codex");
      yield* recordJob(folder, application, JOB);
      yield* proposeRoute(first, ROUTE);
      yield* TestClock.setTime(3000);
      yield* addRunEvent(first, { kind: "agent", text: asks });
      yield* askSite(first, SITE);
      const before = yield* recentWords(application, false);
      yield* answerCard(application, { domain: SITE, confirmed: true });
      yield* TestClock.setTime(4000);
      yield* addRunEvent(first, { kind: "agent", text: after });
      yield* endRun(first, "ended");
      const fill = yield* startRun(application, "codex");
      yield* addRunEvent(fill, { kind: "step", step: "openedJob", detail: ROUTE.url });
      yield* TestClock.setTime(5000);
      yield* addRunEvent(fill, { kind: "agent", text: later });
      return {
        before,
        unready: yield* recentWords(application, false),
        ready: yield* recentWords(application, true),
      };
    });
    const { before, unready, ready } = await onClock(folder, work);
    const words = (told: typeof ready) => told.map(({ who, text }) => `${who}: ${text}`);
    const early = [
      `agent: ${signIn}`,
      `user: ${person}`,
      `agent: ${ROUTE.evidence}`,
      `agent: ${asks}`,
    ];
    assert.deepEqual(words(before), early);
    assert.deepEqual(words(unready), early);
    assert.deepEqual(words(ready), [...early, `agent: ${after}`, `agent: ${later}`]);
  }));

void test("a no to a site and a clear leave the agent's words of before a yes in their place", () =>
  inFolder(async (folder) => {
    const [cleared, kept] = ["The page needs a sign-in.", "I look for another page."];
    const work = Effect.gen(function* () {
      const application = yield* addApplication(APP);
      const turn = yield* startRun(application, "codex");
      yield* addRunEvent(turn, { kind: "agent", text: cleared });
      yield* clearWords(application);
      yield* TestClock.setTime(1000);
      yield* proposeRoute(turn, ROUTE);
      yield* askSite(turn, SITE);
      yield* answerCard(application, { domain: SITE, confirmed: false });
      yield* TestClock.setTime(2000);
      yield* addRunEvent(turn, { kind: "agent", text: kept });
      return yield* recentWords(application, false);
    });
    const told = await onClock(folder, work);
    assert.deepEqual(
      told.map(({ text }) => text),
      [ROUTE.evidence, kept],
    );
  }));
