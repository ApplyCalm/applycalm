// The latest messages of a handover brief, by how far the application is.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepMessage } from "@applycalm/core/messages";
import { addRunEvent, endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { recentWords } from "../src/recent-words.ts";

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

void test("an application that is not ready keeps the agent's words from the turns that looked at the job", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-words-"));
  const [signIn, later] = ["The page needs a sign-in.", "Your CV names the dispatch rebuild."];
  const person = "Please mention my accessibility work.";
  const work = Effect.gen(function* () {
    const application = yield* addApplication(APP);
    yield* keepMessage(application, person);
    const early = yield* startRun(application, "codex");
    yield* addRunEvent(early, { kind: "agent", text: signIn });
    yield* endRun(early, "ended");
    // Until the job is kept, every turn is one that looks at it.
    const before = yield* recentWords(application, false);
    const first = yield* startRun(application, "codex");
    yield* recordJob(folder, application, JOB);
    yield* proposeRoute(first, ROUTE);
    yield* endRun(first, "ended");
    const fit = yield* startRun(application, "codex");
    yield* addRunEvent(fit, { kind: "agent", text: later });
    return {
      before,
      unready: yield* recentWords(application, false),
      ready: yield* recentWords(application, true),
    };
  });
  try {
    const { before, unready, ready } = await Effect.runPromise(
      work.pipe(Effect.provide(storageLayer(folder))),
    );
    const words = (told: typeof ready) => told.map(({ who, text }) => `${who}: ${text}`).toSorted();
    assert.deepEqual(words(before), [`agent: ${signIn}`, `user: ${person}`]);
    assert.deepEqual(words(unready), [`agent: ${ROUTE.evidence}`, `user: ${person}`]);
    assert.deepEqual(
      words(ready),
      [
        `agent: ${ROUTE.evidence}`,
        `agent: ${signIn}`,
        `agent: ${later}`,
        `user: ${person}`,
      ].toSorted(),
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
