// Whether a run's turns may use the person's own setup: only when its route goes to the employer's
// site, on a card the person confirmed and still holds, matched as the guard matches a page
// (Question 104).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import {
  askSite,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  runsOf,
  startRun,
} from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, ManagedRuntime, References } from "effect";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { approvals } from "../../src/main/job-approvals.ts";
import { lastSteps } from "../../src/main/job-cleanup.ts";
import { onEmployerSite, ownSetupsOf, turnSetup } from "../../src/main/own-setup.ts";
import { type HarnessId, runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "../main/tools-of.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";

type Route = Parameters<typeof proposeRoute>[1];

const JOB = {
  company: "Orchard Lane",
  role: "Product Designer",
  description: "Design.",
  language: "en",
};
const BOARD: Route = { kind: "board_only", evidence: "Only a board lists it." };
const EMAIL: Route = { kind: "email", evidence: "The posting says to email the CV." };
const siteAt = (url: string): Route => ({ kind: "employer_site", url, evidence: "Its careers." });

async function inWorkspace<A>(body: (workspace: Workspace, folder: string) => Promise<A>) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-run-"));
  const runtime = ManagedRuntime.make(storageLayer(folder));
  try {
    return await body((effect) => runtime.runPromise(effect), folder);
  } finally {
    await runtime.dispose();
    rmSync(folder, { recursive: true, force: true });
  }
}

/** A recorded application from the posting at `posting`, and a run of it that proposed `route`. */
const routed = (folder: string, posting: string, route: Route) =>
  Effect.gen(function* () {
    const application = yield* addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: posting,
      status: "in_progress",
    });
    yield* recordJob(folder, application, JOB);
    const run = yield* startRun(application, "codex");
    yield* proposeRoute(run, route);
    return { application, run };
  });

/** `routed` to the employer's page at `form`, whose host the person confirmed on its card. */
const confirmed = (folder: string, posting: string, form: string) =>
  Effect.gen(function* () {
    const made = yield* routed(folder, posting, siteAt(form));
    const host = new URL(form).hostname;
    yield* askSite(made.run, host);
    yield* answerCard(made.application, { domain: host, confirmed: true });
    return made;
  });

/** Whether `application` is on a confirmed site once a new run of it proposed `route`. */
const movedTo = (application: number, route: Route) =>
  Effect.gen(function* () {
    yield* proposeRoute(yield* startRun(application, "codex"), route);
    return yield* onEmployerSite(application);
  });

void test("a run is on the employer's site only when its route goes there and the person confirmed the card's host and still holds it", () =>
  inWorkspace(async (workspace, folder) => {
    const onSite = await workspace(
      Effect.gen(function* () {
        const on = function* (posting: string, route: Route) {
          return yield* onEmployerSite((yield* routed(folder, posting, route)).application);
        };
        const held = yield* confirmed(
          folder,
          "https://orchard-lane.example/jobs/4",
          "https://boards.orchard-lane.example/apply",
        );
        const heldOn = yield* onEmployerSite(held.application);
        const rows = yield* listConfirmedSites;
        const row = rows.find((each) => each.applicationId === held.application);
        if (row !== undefined) yield* revokeConfirmedSite(row.id);
        const unrouted = yield* addApplication({
          company: null,
          roleTitle: null,
          location: null,
          sourceUrl: "https://cedar.example/jobs/5",
          status: "in_progress",
        });
        return {
          board: yield* on("https://cedar.example/jobs/1", BOARD),
          email: yield* on("https://cedar.example/jobs/2", EMAIL),
          unconfirmed: yield* on(
            "https://cedar.example/jobs/3",
            siteAt("https://apply.cedar.example/form"),
          ),
          held: heldOn,
          revoked: yield* onEmployerSite(held.application),
          unrouted: yield* onEmployerSite(unrouted),
        };
      }),
    );
    assert.deepEqual(onSite, {
      board: false,
      email: false,
      unconfirmed: false,
      held: true,
      revoked: false,
      unrouted: false,
    });
  }));

void test("a route moved to another port or scheme of a confirmed host is off the confirmed site, and one to another page of it is on it", () =>
  inWorkspace(async (workspace, folder) => {
    const form = "https://careers.orchard.example/form";
    const onSite = await workspace(
      Effect.gen(function* () {
        const { application } = yield* confirmed(folder, "https://orchard.example/jobs/1", form);
        return {
          otherPort: yield* movedTo(
            application,
            siteAt("https://careers.orchard.example:8443/form"),
          ),
          plainHttp: yield* movedTo(application, siteAt("http://careers.orchard.example/form")),
          otherPage: yield* movedTo(application, siteAt("https://careers.orchard.example/apply")),
        };
      }),
    );
    assert.deepEqual(onSite, { otherPort: false, plainHttp: false, otherPage: true });
  }));

void test("a route moved off an unconfirmed employer site while it is read is read before the move or after it, off the confirmed site both times", () =>
  inWorkspace(async (workspace, folder) => {
    const reads = await workspace(
      Effect.gen(function* () {
        const posting = "https://cedar.example/jobs/9";
        const { application } = yield* routed(
          folder,
          posting,
          siteAt("https://apply.cedar.example/form"),
        );
        const seen: boolean[] = [];
        for (let round = 0; round < 10; round += 1) {
          const run = yield* startRun(application, "codex");
          yield* proposeRoute(run, siteAt("https://apply.cedar.example/form"));
          const both = Effect.all([onEmployerSite(application), proposeRoute(run, BOARD)], {
            concurrency: "unbounded",
          });
          const [read] = yield* Effect.provideService(both, References.MaxOpsBeforeYield, 1);
          seen.push(read);
        }
        return seen;
      }),
    );
    assert.deepEqual(
      reads,
      Array.from({ length: 10 }, () => false),
    );
  }));

/** What the person set for Codex, with an argument typed while `set` says so. */
const typedIn = (set: { readonly typed?: boolean }) =>
  toolsOf({}, () => ({
    language: "en",
    appearance: "system",
    ...(set.typed === true ? { tools: { codex: { args: "--made-up" } } } : {}),
  }));

/** A run on a confirmed site and what its turns read, with the choices of `set`. */
async function turnsWith(
  workspace: Workspace,
  folder: string,
  set: { readonly on: boolean; readonly typed?: boolean; readonly tool?: HarnessId },
) {
  const link = "https://orchard.example/jobs/1";
  const { application, run } = await workspace(
    confirmed(folder, link, "https://careers.orchard.example/form"),
  );
  const made = await setup(workspace, folder, () => fakeHarness([]));
  const choices = {
    ownSetup: (tool: HarnessId) => set.on && tool === (set.tool ?? "codex"),
    toolsNow: typedIn(set).now,
  };
  const options = { ...made.options, ...choices, changed: () => undefined };
  const runs = {
    ownSetups: new Set<number>(),
    untold: new Map(),
    driven: new Map(),
    working: new Map(),
    latestRun: new Map(),
    quitting: {
      now: false,
      turns: new Set<Promise<unknown>>(),
      ofJob: new Map(),
      deleted: new Set<number>(),
    },
    approvals: approvals(options),
    options,
  };
  const first = { application, link, turn: words(link) };
  const held = {
    run,
    agent: runAgent(folder, { language: "en", appearance: "light" }, undefined),
    ended: new AbortController().signal,
  };
  const noted = async () =>
    (await workspace(runsOf(application))).flatMap(({ events }) =>
      events.filter(({ kind }) => kind === "ownSetup"),
    ).length;
  return { runs, first, scope: { ...first, tools: emptyServer }, held, noted, run };
}

const LOCKED = { ownSetup: false, asks: undefined };
const setupIn = async (...asked: Parameters<typeof turnSetup>) => {
  const { tools: _tools, ...own } = await turnSetup(...asked);
  return own;
};

void test("a turn counts from before its agent starts until its last step, also once the setting is off", () =>
  inWorkspace(async (workspace, folder) => {
    const set = { on: false };
    const { runs, scope, held, noted, run } = await turnsWith(workspace, folder, set);
    const { ownSetupWorks } = ownSetupsOf(runs);
    assert.deepEqual(await setupIn(runs, scope, held), LOCKED);
    assert.deepEqual([ownSetupWorks(), await noted()], [false, 0]);
    set.on = true;
    // Seen as the note for the feed is written, so no phone touches the tab as the agent starts.
    const seen: boolean[] = [];
    const watched: Workspace = (effect) => {
      seen.push(ownSetupWorks());
      return workspace(effect);
    };
    const own = await turnSetup(
      { ...runs, options: { ...runs.options, workspace: watched } },
      scope,
      held,
    );
    assert.deepEqual([own.ownSetup, typeof own.asks], [true, "function"]);
    assert.deepEqual([seen, await noted()], [[false, true], 1]);
    set.on = false;
    assert.equal(ownSetupWorks(), true);
    for (const step of lastSteps(runs, scope, run, {})) await step();
    assert.equal(ownSetupWorks(), false);
  }));

void test("Claude Code runs with the person's setup by a yes of its own, and never by that for Codex", () =>
  inWorkspace(async (workspace, folder) => {
    const settings = { language: "en", appearance: "light", cliModel: "claude/sample" } as const;
    const agent = runAgent(folder, settings, undefined);
    for (const tool of ["codex", "claude"] as const) {
      const { runs, first, scope, held, noted } = await turnsWith(workspace, folder, {
        on: true,
        tool,
      });
      const claude = { ...held, agent };
      assert.deepEqual(await setupIn(runs, first, claude), LOCKED);
      const { ownSetup, asks } = await turnSetup(runs, scope, claude);
      const theirs = tool === "claude";
      assert.deepEqual([ownSetup, typeof asks], [theirs, theirs ? "function" : "undefined"]);
      assert.equal(ownSetupsOf(runs).ownSetupWorks(), theirs);
      assert.equal(await noted(), theirs ? 1 : 0);
    }
  }));

void test("a turn picked for a removed account never counts what is typed for its provider's own tool", () =>
  inWorkspace(async (workspace, folder) => {
    const { runs, scope, held, run } = await turnsWith(workspace, folder, { on: false });
    const settings: Settings = {
      language: "en",
      appearance: "system",
      tools: { claude: { args: "--made-up" } },
    };
    const options = { ...runs.options, toolsNow: toolsOf({}, () => settings).now };
    const pick = { model: null, effort: null, serviceTier: null, cliModel: "claude/sample" };
    const picked = (account: string | null) => ({
      ...held,
      agent: runAgent(folder, settings, { ...pick, account }),
    });
    const removed = picked("claude-11111111-1111-4111-8111-111111111111");
    assert.equal(removed.agent.removed, true);
    assert.deepEqual(await setupIn({ ...runs, options }, scope, removed), LOCKED);
    assert.equal(runs.ownSetups.has(run), false);
    assert.deepEqual(await setupIn({ ...runs, options }, scope, picked(null)), LOCKED);
    assert.equal(runs.ownSetups.has(run), true);
  }));

void test("a Codex with typed settings alone runs locked and asks the person, but not in a first turn", () =>
  inWorkspace(async (workspace, folder) => {
    const set = { on: false, typed: true };
    const { runs, first, scope, held, noted } = await turnsWith(workspace, folder, set);
    assert.deepEqual(await setupIn(runs, first, held), LOCKED);
    const { ownSetup, asks } = await turnSetup(runs, scope, held);
    assert.deepEqual([ownSetup, typeof asks, await noted()], [false, "function", 0]);
    assert.equal(ownSetupsOf(runs).ownSetupWorks(), true);
  }));
