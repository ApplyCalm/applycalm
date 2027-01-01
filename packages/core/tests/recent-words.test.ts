// The latest messages of a handover brief, by how far the application is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepMessage } from "@applycalm/core/messages";
import { addRunEvent, askSite, endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { clearWords } from "../src/message-clear.ts";
import { recentWords } from "../src/recent-words.ts";
import { inFolder, run as runIn } from "./folder.ts";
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
      yield* keepMessage(application, person);
      // The page did not open, so this turn kept no step.
      const early = yield* startRun(application, "codex");
      yield* addRunEvent(early, { kind: "agent", text: signIn });
      yield* endRun(early, "ended");
      const first = yield* startRun(application, "codex");
      yield* recordJob(folder, application, JOB);
      yield* proposeRoute(first, ROUTE);
      yield* addRunEvent(first, { kind: "agent", text: asks });
      yield* askSite(first, SITE);
      const before = yield* recentWords(application, false);
      yield* answerCard(application, { domain: SITE, confirmed: true });
      yield* addRunEvent(first, { kind: "agent", text: after });
      yield* endRun(first, "ended");
      const fill = yield* startRun(application, "codex");
      yield* addRunEvent(fill, { kind: "step", step: "openedJob", detail: ROUTE.url });
      yield* addRunEvent(fill, { kind: "agent", text: later });
      return {
        before,
        unready: yield* recentWords(application, false),
        ready: yield* recentWords(application, true),
      };
    });
    const { before, unready, ready } = await runIn(storageLayer(folder), work);
    const words = (told: typeof ready) => told.map(({ who, text }) => `${who}: ${text}`).toSorted();
    const early = [
      ...[signIn, asks, ROUTE.evidence].map((text) => `agent: ${text}`),
      `user: ${person}`,
    ].toSorted();
    assert.deepEqual(words(before), early);
    assert.deepEqual(words(unready), early);
    assert.deepEqual(words(ready), [...early, `agent: ${after}`, `agent: ${later}`].toSorted());
  }));

void test("a no to a site and a clear leave the agent's words of before a yes in their place", () =>
  inFolder(async (folder) => {
    const [cleared, kept] = ["The page needs a sign-in.", "I look for another page."];
    const work = Effect.gen(function* () {
      const application = yield* addApplication(APP);
      const run = yield* startRun(application, "codex");
      yield* addRunEvent(run, { kind: "agent", text: cleared });
      yield* clearWords(application);
      yield* proposeRoute(run, ROUTE);
      yield* askSite(run, SITE);
      yield* answerCard(application, { domain: SITE, confirmed: false });
      yield* addRunEvent(run, { kind: "agent", text: kept });
      return yield* recentWords(application, false);
    });
    const told = await runIn(storageLayer(folder), work);
    assert.deepEqual(told.map(({ text }) => text).toSorted(), [ROUTE.evidence, kept].toSorted());
  }));
