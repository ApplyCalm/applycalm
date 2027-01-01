// The person takes a site back while the agent of the application is still being started: the turn
// ends before the agent gets its task, which holds the profile. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import {
  endRun,
  listConfirmedSites,
  revokeConfirmedSite,
  runsOf,
  startRun,
} from "@applycalm/core/runs";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { lastSteps } from "../../src/main/job-cleanup.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import type { Made } from "../../src/main/job-tools.ts";
import { startsByYes } from "../../src/main/untold-turns.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, choose, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

const TASK = "Work at Lumen Atlas, Support Engineer";

/** An application whose job is kept and whose employer's site the person confirmed. */
async function confirmed(workspace: Workspace, folder: string) {
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: LINK,
      status: "in_progress",
    }),
  );
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
  return application;
}

/** The person's press on Remove beside the site of `application` in Settings. */
async function takeBack(workspace: Workspace, application: number) {
  const rows = await workspace(listConfirmedSites);
  const site = rows.find((row) => row.applicationId === application);
  assert.ok(site);
  await workspace(revokeConfirmedSite(site.id));
}

/** Runs `body` with the turns of an application on a confirmed site, whose agent works as `end` says. */
const onSite = (
  end: FakeEnd,
  body: (at: {
    workspace: Workspace;
    folder: string;
    jobs: ReturnType<typeof jobRuns>;
    application: number;
    told: string[];
    turn: (tools?: typeof emptyServer) => Promise<void>;
    ended: () => Promise<unknown>;
  }) => Promise<void>,
) =>
  inWorkspace(async (workspace, folder) => {
    const application = await confirmed(workspace, folder);
    const told: string[] = [];
    const { options } = await setup(workspace, folder, () =>
      fakeHarness([], end, async (task) => void told.push(task)),
    );
    const jobs = jobRuns({ ...options, changed: () => undefined });
    const turn = (tools = emptyServer) => {
      const given = { ...words(LINK), task: TASK };
      return jobs.turnThenFit({ application, link: LINK, turn: given, tools, onSite: true });
    };
    const ended = async () => {
      // The first run confirmed the site.
      const last = (await workspace(runsOf(application)))[1];
      const how = last?.events.find((event) => event.kind === "ended");
      return how?.kind === "ended" ? how.reason : last?.state;
    };
    try {
      await body({ workspace, folder, jobs, application, told, turn, ended });
    } finally {
      await jobs.quit();
    }
  });

void test("a site taken back while the agent starts ends the turn before the agent has its task", async () => {
  const starting = Promise.withResolvers<void>();
  const up = Promise.withResolvers<void>();
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await onSite({ starts }, async ({ workspace, jobs, application, told, turn, ended }) => {
    const over = turn();
    await starting.promise;
    await takeBack(workspace, application);
    await jobs.siteTakenBack();
    up.resolve();
    await over;
    assert.deepEqual(told, []);
    assert.equal(await ended(), "byPerson");
  });
});

/** Counts each start of the agent, before it has its task. */
function startsCounted() {
  const seen = { starts: 0 };
  return { seen, starts: async () => void (seen.starts += 1) };
}

void test("a site taken back while the turn's tools start starts no agent", () => {
  const { seen, starts } = startsCounted();
  return onSite({ starts }, async ({ workspace, jobs, application, told, turn, ended }) => {
    await turn(async () => {
      await takeBack(workspace, application);
      await jobs.siteTakenBack();
      return emptyServer();
    });
    assert.deepEqual([seen.starts, told], [0, []]);
    assert.equal(await ended(), "byPerson");
  });
});

void test("a turn goes on when another application's site is taken back as its agent starts", async () => {
  const starting = Promise.withResolvers<void>();
  const up = Promise.withResolvers<void>();
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await onSite({ starts }, async ({ workspace, folder, jobs, told, turn, ended }) => {
    const other = await confirmed(workspace, folder);
    const over = turn();
    await starting.promise;
    await takeBack(workspace, other);
    await jobs.siteTakenBack();
    up.resolve();
    await over;
    assert.deepEqual(told, [TASK]);
    assert.equal(await ended(), "ended");
  });
});

void test("a turn whose agent has its task goes on when the site is taken back", async () => {
  const atWork = Promise.withResolvers<void>();
  const done = Promise.withResolvers<void>();
  const released = () => {
    atWork.resolve();
    return done.promise;
  };
  await onSite({ released }, async ({ workspace, jobs, application, told, turn, ended }) => {
    const over = turn();
    await atWork.promise;
    await takeBack(workspace, application);
    await jobs.siteTakenBack();
    done.resolve();
    await over;
    assert.deepEqual(told, [TASK]);
    assert.equal(await ended(), "ended");
  });
});

void test("a site taken back before its turn starts gives that turn no agent", () => {
  const { seen, starts } = startsCounted();
  return onSite({ starts }, async ({ workspace, application, told, turn, ended }) => {
    await takeBack(workspace, application);
    await turn();
    assert.deepEqual([seen.starts, told], [0, []]);
    assert.equal(await ended(), "byPerson");
  });
});

void test("the turn an application goes on with starts no agent once its site is taken back", async () => {
  const starting = Promise.withResolvers<void>();
  const up = Promise.withResolvers<void>();
  const starts = () => {
    starting.resolve();
    return up.promise;
  };
  await onSite({ starts }, async ({ workspace, jobs, application, told, ended }) => {
    await addSupportCv(workspace);
    const over = jobs.goOn(application, LINK);
    await starting.promise;
    await takeBack(workspace, application);
    await jobs.siteTakenBack();
    up.resolve();
    await over;
    assert.deepEqual(told, []);
    assert.equal(await ended(), "byPerson");
  });
});

void test("tailoring asked for after the site was taken back still runs, as it reads no site", () =>
  onSite({}, async ({ workspace, jobs, application, told }) => {
    const cv = await addSupportCv(workspace);
    const run = await workspace(startRun(application, "codex"));
    await choose(workspace, application, run, cv);
    await workspace(endRun(run, "ended"));
    await takeBack(workspace, application);
    await jobs.goOn(application, LINK);
    assert.equal(told.length, 1);
  }));

void test("a turn's last steps let its tabs go, unless a newer turn of its application works", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application, link } = await setup(workspace, folder, () => fakeHarness([]));
    const over: number[] = [];
    const kept: KeptPages = {
      room: () => true,
      waiting: () => 0,
      holders: () => [],
      given: () => undefined,
      turnsTabs: () => [],
      turnIn: () => undefined,
      turnOver: (id) => over.push(id),
      shown: () => undefined,
    };
    const newer = new AbortController();
    const runs = {
      options: { ...options, kept },
      quitting: {
        now: false,
        turns: new Set<Promise<unknown>>(),
        ofJob: new Map(),
        deleted: new Set<number>(),
      },
      ownSetups: new Set<number>(),
      untold: new Map(),
      driven: new Map(),
      working: new Map(),
      latestRun: new Map(),
    };
    const run = await workspace(startRun(application, "codex"));
    const scope = { application, link, turn: words(link) };
    const ends = async () => {
      for (const step of lastSteps(runs, scope, run, {})) await step();
    };
    runs.latestRun.set(application, { run: run + 1, over: newer.signal });
    await ends();
    assert.deepEqual(over, []);
    newer.abort();
    await ends();
    assert.deepEqual(over, [application]);
  }));

void test("a turn by a yes that fails before its launch leaves nothing for a sign-in to end", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application, link } = await setup(workspace, folder, () => fakeHarness([]));
    const quitting = {
      now: false,
      turns: new Set<Promise<unknown>>(),
      ofJob: new Map(),
      deleted: new Set<number>(),
    };
    const runs = {
      options,
      quitting,
      ownSetups: new Set<number>(),
      untold: new Map(),
      driven: new Map(),
      working: new Map(),
      latestRun: new Map(),
    };
    const made: Made = {};
    startsByYes(runs, application, made, options.agentOf(undefined));
    assert.equal(runs.untold.size, 1);
    const run = await workspace(startRun(application, "codex"));
    const scope = { application, link, turn: words(link) };
    for (const step of lastSteps(runs, scope, run, made)) await step();
    assert.equal(runs.untold.size, 0);
  }));
