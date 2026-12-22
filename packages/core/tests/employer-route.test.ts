// A run's route and the sites the person holds, read together while the person answers a card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, References } from "effect";
import { addApplication } from "../src/applications.ts";
import {
  askSite,
  employerRoute,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  startRun,
} from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";
import { answerCard } from "./site-card.ts";

const ALDER = "careers.alder.example";

/** A card for `url` that the person answers yes to, in a run of its own. */
const confirmCard = (application: number, url: string) =>
  Effect.gen(function* () {
    const runId = yield* startRun(application, "codex");
    yield* proposeRoute(runId, { kind: "employer_site", url, evidence: "Another." });
    yield* askSite(runId, new URL(url).hostname);
    yield* answerCard(application, { domain: new URL(url).hostname, confirmed: true });
  });

/** An application whose alder card the person revoked, with a new alder card waiting for a yes. */
const revokedThenAsked = (job: string) =>
  Effect.gen(function* () {
    const appId = yield* addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: job,
      status: "in_progress",
    });
    yield* confirmCard(appId, "https://apply.larkspur.example/form");
    yield* confirmCard(appId, "https://careers.alder.example/old");
    const row = (yield* listConfirmedSites).find(
      (each) => each.applicationId === appId && each.domain === ALDER,
    );
    if (row === undefined) return yield* Effect.die(new Error("alder is not confirmed"));
    yield* revokeConfirmedSite(row.id);
    const runId = yield* startRun(appId, "codex");
    const fresh = "https://careers.alder.example/new";
    yield* proposeRoute(runId, { kind: "employer_site", url: fresh, evidence: "Another." });
    yield* askSite(runId, ALDER);
    return appId;
  });

/** Reads the route before, beside and after a yes that starts `steps` turns of the scheduler later. */
const readsAround = (steps: number) =>
  Effect.gen(function* () {
    const appId = yield* revokedThenAsked(`https://jobs.example.com/race/${steps}`);
    const before = yield* employerRoute(appId);
    const later = Effect.forEach(Array.from({ length: steps }), () => Effect.yieldNow);
    const yes = answerCard(appId, { domain: ALDER, confirmed: true });
    const both = Effect.all([employerRoute(appId), Effect.andThen(later, yes)], {
      concurrency: "unbounded",
    });
    const [during] = yield* Effect.provideService(both, References.MaxOpsBeforeYield, 1);
    return { before, during, after: yield* employerRoute(appId) };
  });

void test("a route read beside a yes to a revoked host's new card is all from before the yes or all from after it", () =>
  inFolder(async (folder) => {
    // The yes starts later in each round, so in one of them it lands between two of the reads.
    const steps = Array.from({ length: 16 }, (_, each) => each);
    const rounds = await run(storageLayer(folder), Effect.forEach(steps, readsAround));
    for (const { before, during, after } of rounds) {
      assert.notDeepEqual(before, after);
      const seen = JSON.stringify(during);
      assert.ok(
        [before, after].some((each) => JSON.stringify(each) === seen),
        seen,
      );
    }
  }));
