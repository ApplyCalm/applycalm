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

/** An application with a new alder card waiting for a yes: a portal's, or one after a revoked one. */
const askedAgain = (job: string, portal: boolean) =>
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
    if (!portal) yield* revokeConfirmedSite(row.id);
    const runId = yield* startRun(appId, "codex");
    const fresh = "https://careers.alder.example/new";
    yield* proposeRoute(runId, { kind: "employer_site", url: fresh, evidence: "Another." });
    yield* askSite(runId, ALDER, portal);
    return appId;
  });

/** Waits `count` turns of the scheduler, or none below zero. */
const turns = (count: number) =>
  Effect.forEach(Array.from({ length: Math.max(0, count) }), () => Effect.yieldNow);

/**
 * Reads the route before, beside and after a yes that starts `steps` turns of the scheduler after
 * the read, or before it where `steps` is below zero.
 */
const readsAround = (steps: number, portal: boolean) =>
  Effect.gen(function* () {
    const appId = yield* askedAgain(`https://jobs.example.com/race/${steps}`, portal);
    const before = yield* employerRoute(appId);
    const read = Effect.andThen(turns(-steps), employerRoute(appId));
    const yes = answerCard(appId, { domain: ALDER, confirmed: true });
    const both = Effect.all([read, Effect.andThen(turns(steps), yes)], {
      concurrency: "unbounded",
    });
    const [during] = yield* Effect.provideService(both, References.MaxOpsBeforeYield, 1);
    return { before, during, after: yield* employerRoute(appId) };
  });

// Only a yes to a portal's card changes the address with the sites.
for (const [card, portal] of [
  ["a revoked host's new card", false],
  ["a portal's card", true],
] as const)
  void test(`a route read beside a yes to ${card} is all from before the yes or all from after it`, () =>
    inFolder(async (folder) => {
      // The yes starts later in each round, so in one of them it lands between two of the reads.
      const steps = Array.from({ length: 32 }, (_, each) => each - 16);
      const rounds = await run(
        storageLayer(folder),
        Effect.forEach(steps, (step) => readsAround(step, portal)),
      );
      for (const { before, during, after } of rounds) {
        assert.equal(before.address !== after.address, portal);
        assert.notDeepEqual(before.sites, after.sites);
        const seen = JSON.stringify(during);
        assert.ok(
          [before, after].some((each) => JSON.stringify(each) === seen),
          seen,
        );
      }
    }));
