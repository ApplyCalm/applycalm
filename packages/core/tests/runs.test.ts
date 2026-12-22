import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, listApplications, type NewApplication } from "../src/applications.ts";
import {
  addRunEvent,
  askSite,
  confirmedHosts,
  endRun,
  endWorkingRuns,
  keepFound,
  AskChanged,
  NoSiteAsked,
  RouteNeedsAddress,
  RouteProposal,
  RunEnded,
  SiteAskOpen,
  proposeRoute,
  RunNotFound,
  SiteNotRouted,
  runsOf,
  startRun,
} from "../src/runs.ts";
import type { RunEventInput } from "../src/run-events.ts";
import { storageLayer } from "../src/storage.ts";
import { moveApplication } from "../src/tracking.ts";
import { inFolder, plain, run } from "./folder.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress",
};
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
const HOST = "apply.workable.example";
const EVIDENCE = "Kestrel Maps' careers page links to this form.";
const ON_SITE: RouteProposal = { kind: "employer_site", url: FORM, evidence: EVIDENCE };

// 2026-12-02 at 09:30 UTC, then a minute at a time, so each saved time is known.
const NOW = Date.UTC(2026, 11, 2, 9, 30);
const MINUTE = 60_000;
const iso = (at: number) => new Date(at).toISOString();
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());
const atTime = <A, E>(
  folder: string,
  at: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) => run(withClock(folder), TestClock.setTime(at).pipe(Effect.andThen(effect)));
/** The kind of error `effect` fails with. */
const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), Effect.flip(effect));

/** A new application and a run of it, both started at NOW. */
const started = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  const runId = await atTime(folder, NOW, startRun(application, "codex"));
  return { application, runId };
};

const applyUrl = (folder: string) =>
  run(
    storageLayer(folder),
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT route, apply_url AS applyUrl FROM applications`);
    }),
  );

void test("a run starts working with no events, and keeps each event in order with its time", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const opened: RunEventInput = {
      kind: "step",
      step: "openedJob",
      detail: "https://jobs.example.com/kestrel-maps/frontend",
    };
    await atTime(folder, NOW + MINUTE, addRunEvent(runId, opened));
    await atTime(folder, NOW + 2 * MINUTE, addRunEvent(runId, { kind: "step", step: "readJob" }));
    assert.deepEqual(await run(storageLayer(folder), runsOf(application)), [
      {
        id: runId,
        state: "working",
        startedAt: iso(NOW),
        endedAt: null,
        events: [
          { ...opened, at: iso(NOW + MINUTE) },
          { kind: "step", step: "readJob", at: iso(NOW + 2 * MINUTE) },
        ],
      },
    ]);
  }));

void test("a run ends as it ended, at the time it ended", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW + MINUTE, endRun(runId, "failed"));
    const [ended] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual([ended?.state, ended?.endedAt], ["failed", iso(NOW + MINUTE)]);
  }));

void test("a run that ends early keeps why as its last event, at the time it ended", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const second = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + MINUTE,
      endRun(runId, "failed", { kind: "ended", reason: "signedOut" }),
    );
    await atTime(
      folder,
      NOW + MINUTE,
      endRun(second, "ended", { kind: "ended", reason: "byPerson" }),
    );
    const [failed, stopped] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(failed?.events, [
      { kind: "ended", reason: "signedOut", at: iso(NOW + MINUTE) },
    ]);
    assert.deepEqual(
      [stopped?.state, stopped?.events.at(-1)],
      ["ended", { kind: "ended", reason: "byPerson", at: iso(NOW + MINUTE) }],
    );
  }));

void test("a run keeps the Codex account it started, by id and name, and what it asked Codex for", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const used: RunEventInput = {
      kind: "agentUsed",
      account: "codex-work",
      accountName: "Work",
      model: "gpt-made-up",
      effort: "high",
      serviceTier: null,
    };
    await atTime(folder, NOW, addRunEvent(runId, used));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events, [{ ...used, at: iso(NOW) }]);
  }));

void test("a run that waits for the person's word on another provider keeps its address", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const provider = "https://llm.example/v1";
    await atTime(folder, NOW + MINUTE, endRun(runId, "failed", { kind: "provider", provider }));
    const [asked] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(asked?.events, [{ kind: "provider", provider, at: iso(NOW + MINUTE) }]);
  }));

void test("at start, a run the app left at work ends as cut off, and a run that ended stays", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const done = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, endRun(done, "ended"));
    await atTime(folder, NOW + 2 * MINUTE, endWorkingRuns);
    const [left, ended] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(
      [left?.id, left?.state, left?.endedAt],
      [runId, "failed", iso(NOW + 2 * MINUTE)],
    );
    assert.deepEqual(left?.events, [
      { kind: "ended", reason: "stopped", cutOff: "agent", at: iso(NOW + 2 * MINUTE) },
    ]);
    assert.deepEqual(
      [ended?.state, ended?.endedAt, ended?.events],
      ["ended", iso(NOW + MINUTE), []],
    );
  }));

void test("each application lists only its own runs, the first first", () =>
  inFolder(async (folder) => {
    const first = await started(folder);
    const second = await atTime(folder, NOW, startRun(first.application, "codex"));
    const other = await started(folder);
    const ids = async (application: number) =>
      (await run(storageLayer(folder), runsOf(application))).map((each) => each.id);
    assert.deepEqual(await ids(first.application), [first.runId, second]);
    assert.deepEqual(await ids(other.application), [other.runId]);
  }));

void test("a route on the employer's site keeps its address, and the feed shows it and the evidence", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW + MINUTE, proposeRoute(runId, ON_SITE));
    assert.deepEqual(await applyUrl(folder), [{ route: "employer_site", applyUrl: FORM }]);
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.equal(saved?.updatedAt, iso(NOW + MINUTE));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events, [
      { kind: "step", step: "foundApplyPage", detail: FORM, at: iso(NOW + MINUTE) },
      { kind: "agent", text: EVIDENCE, at: iso(NOW + MINUTE) },
    ]);
  }));

void test("a route with no employer's page keeps no address and finds no apply page", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(
      folder,
      NOW + MINUTE,
      proposeRoute(runId, { kind: "board_only", evidence: EVIDENCE }),
    );
    assert.deepEqual(await applyUrl(folder), [{ route: "board_only", applyUrl: null }]);
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events, [{ kind: "agent", text: EVIDENCE, at: iso(NOW + MINUTE) }]);
  }));

void test("a site ask names the host of the route's address, and waits on the person", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW + MINUTE, proposeRoute(runId, ON_SITE));
    // A host the route did not give, or a route with no site, is refused, and nothing is kept.
    assert.ok(
      (await failure(folder, askSite(runId, "kestrelmaps.example"))) instanceof SiteNotRouted,
    );
    await atTime(folder, NOW + 2 * MINUTE, askSite(runId, "Apply.Workable.Example"));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), {
      kind: "site",
      address: FORM,
      domain: HOST,
      at: iso(NOW + 2 * MINUTE),
    });
    assert.equal(kept?.events.length, 3);
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.equal(saved?.status, "needs_you");
    // An ask confirms nothing: only the person's answer does.
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
  }));

void test("a site ask before a route on the employer's site is refused", () =>
  inFolder(async (folder) => {
    const { runId } = await started(folder);
    assert.ok((await failure(folder, askSite(runId, HOST))) instanceof SiteNotRouted);
    await atTime(folder, NOW, proposeRoute(runId, { kind: "email", evidence: EVIDENCE }));
    assert.ok((await failure(folder, askSite(runId, HOST))) instanceof SiteNotRouted);
  }));

void test("the person's yes confirms the host for that application only", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const other = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: true }));
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), [HOST]);
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(other.application)), []);
    const routes = await applyUrl(folder);
    assert.deepEqual(routes[0], { route: "employer_site", applyUrl: FORM });
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), {
      kind: "siteAnswer",
      confirmed: true,
      at: iso(NOW + MINUTE),
    });
    const saved = await run(storageLayer(folder), listApplications);
    assert.equal(saved.find((each) => each.id === application)?.status, "in_progress");
  }));

void test("Not this site keeps the answer, confirms nothing and withdraws the route", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: false }));
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
    // The agent looks again, so the route that named the site it turned down is not kept.
    assert.deepEqual(await applyUrl(folder), [{ route: null, applyUrl: null }]);
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), {
      kind: "siteAnswer",
      confirmed: false,
      at: iso(NOW + MINUTE),
    });
  }));

void test("Not this site on a host the person confirmed before unconfirms it for that application only", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const other = await started(folder);
    for (const each of [{ application, runId }, other]) {
      await atTime(folder, NOW, proposeRoute(each.runId, ON_SITE));
      await atTime(folder, NOW, askSite(each.runId, HOST));
      await atTime(folder, NOW, answerCard(each.application, { domain: HOST, confirmed: true }));
    }
    await atTime(folder, NOW + MINUTE, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW + MINUTE, askSite(runId, HOST));
    await atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: false }));
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(other.application)), [HOST]);
  }));

void test("Not this site after the person moved the application out of work withdraws the route, and the move stays", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW, endRun(runId, "ended", { kind: "ended", reason: "byPerson" }));
    await atTime(folder, NOW, moveApplication(application, "archived"));
    await atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: false }));
    assert.deepEqual(await applyUrl(folder), [{ route: null, applyUrl: null }]);
    const saved = await run(storageLayer(folder), listApplications);
    assert.equal(saved[0]?.status, "archived");
  }));

void test("an answer with no open ask is refused, so a second press confirms nothing more", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    assert.ok(
      (await failure(folder, answerCard(application, { domain: HOST, confirmed: true }))) instanceof
        NoSiteAsked,
    );
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: false }));
    assert.ok(
      (await failure(folder, answerCard(application, { domain: HOST, confirmed: true }))) instanceof
        NoSiteAsked,
    );
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
  }));

void test("a run that is not kept takes no event, route or ask", () =>
  inFolder(async (folder) => {
    const missing = 99;
    assert.ok(
      (await failure(folder, addRunEvent(missing, { kind: "step", step: "readJob" }))) instanceof
        RunNotFound,
    );
    assert.ok((await failure(folder, proposeRoute(missing, ON_SITE))) instanceof RunNotFound);
    assert.ok((await failure(folder, askSite(missing, HOST))) instanceof RunNotFound);
  }));

void test("an answer names the site the card showed, so an ask that changed confirms nothing", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    const stale = answerCard(application, { domain: "kestrelmaps.example", confirmed: true });
    assert.ok((await failure(folder, stale)) instanceof AskChanged);
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), []);
  }));

void test("while an ask waits on the person, the run takes no new route or ask", () =>
  inFolder(async (folder) => {
    const { runId } = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    const elsewhere = { ...ON_SITE, url: "https://kestrelmaps.example/apply" };
    assert.ok((await failure(folder, proposeRoute(runId, elsewhere))) instanceof SiteAskOpen);
    assert.ok((await failure(folder, askSite(runId, HOST))) instanceof SiteAskOpen);
    assert.deepEqual(await applyUrl(folder), [{ route: "employer_site", applyUrl: FORM }]);
  }));

void test("a run that ended takes nothing more from the agent, and the person's answer still lands", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW, endRun(runId, "ended", { kind: "ended", reason: "byPerson" }));
    const said: RunEventInput = { kind: "agent", text: "Found the form." };
    assert.ok((await failure(folder, addRunEvent(runId, said))) instanceof RunEnded);
    const elsewhere = { ...ON_SITE, url: "https://kestrelmaps.example/apply" };
    assert.ok((await failure(folder, proposeRoute(runId, elsewhere))) instanceof RunEnded);
    await atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: true }));
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), [HOST]);
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(
      kept?.events.map((event) => event.kind),
      ["step", "agent", "site", "ended", "siteAnswer"],
    );
  }));

void test("an ask an earlier run left is answered in that run", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: true }));
    assert.deepEqual(await run(storageLayer(folder), confirmedHosts(application)), [HOST]);
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.equal(first?.events.at(-1)?.kind, "siteAnswer");
    assert.deepEqual(second?.events, []);
  }));

void test("a route's address has no user name or password, whose host would read as another", () => {
  const valid = Schema.is(RouteProposal);
  assert.ok(valid(ON_SITE));
  for (const url of [
    "https://apply.workable.example@scam.example/kestrel-maps",
    "https://kestrel:secret@apply.workable.example/kestrel-maps",
  ]) {
    assert.equal(valid({ ...ON_SITE, url }), false, url);
  }
});

void test("a route on the employer's site with no address is refused, and nothing is kept", () =>
  inFolder(async (folder) => {
    const { application, runId } = await started(folder);
    const bare = proposeRoute(runId, { kind: "employer_site", evidence: EVIDENCE });
    assert.ok((await failure(folder, bare)) instanceof RouteNeedsAddress);
    assert.deepEqual(await applyUrl(folder), [{ route: null, applyUrl: null }]);
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events, []);
  }));

void test("a found link is kept with its step or not at all, and an earlier search's link stays", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const application = await run(layer, addApplication({ ...KESTREL, sourceUrl: null }));
    const first = await run(layer, startRun(application, "codex"));
    const found = "https://kestrelmaps.example/careers/frontend-maps";
    // A step that cannot be kept, here of a run that does not exist, keeps no link either.
    const missing = await run(layer, Effect.flip(keepFound(application, first + 1, found)));
    assert.ok(missing instanceof RunNotFound);
    assert.equal((await run(layer, listApplications))[0]?.sourceUrl, null);
    assert.equal(await run(layer, keepFound(application, first, found)), found);
    await run(layer, endRun(first, "ended"));
    // A later search of the same application answers the link kept first, and adds no step.
    const second = await run(layer, startRun(application, "codex"));
    assert.equal(await run(layer, keepFound(application, second, FORM)), found);
    assert.equal((await run(layer, listApplications))[0]?.sourceUrl, found);
    const steps = (await run(layer, runsOf(application))).map((each) =>
      each.events.flatMap((event) =>
        event.kind === "step" ? [`${event.step} ${event.detail}`] : [],
      ),
    );
    assert.deepEqual(steps, [["foundJob kestrelmaps.example/careers/frontend-maps"], []]);
  }));
