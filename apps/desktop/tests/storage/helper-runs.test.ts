// The helpers the person asks beside an application's turns, on a model they named with `@`
// (ARCHITECTURE §3.7). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { deleteApplication } from "@applycalm/core/delete";
import { helpersOf } from "@applycalm/core/helpers";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness, type FakeEnd } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { askHelper, type PickServices } from "../../src/main/job-agent.ts";
import { personHelpers } from "../../src/main/helper-runs.ts";
import { type JobRuns, jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { PickedCodex } from "../../src/main/import-harness.ts";
import type { Settings } from "../../src/shared/settings.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { tempFolder } from "../temp-folder.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

const SETTINGS: Settings = { language: "en", appearance: "light" };
const OPUS = { cli: "claude", model: "claude/opus" } as const;

/** No run can be saved as over until `allowEnds`, as on a full disk. */
const refuseEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse_end BEFORE UPDATE ON agent_runs
              BEGIN SELECT RAISE(ABORT, 'Cannot save the end'); END`;
});
const allowEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TRIGGER refuse_end`;
});

interface Asked {
  readonly workspace: Workspace;
  readonly application: number;
  readonly link: string;
  readonly folder: string;
  readonly jobs: JobRuns;
  /** What each harness was made with, its own setup or not, in order. */
  readonly made: { readonly ownSetup: boolean | undefined; readonly picked?: PickedCodex }[];
  readonly ask: (text: string, to?: string) => ReturnType<typeof askHelper>;
  readonly helpers: () => Promise<string[]>;
  /** Ends once the page was told of a change after which `stands` holds. */
  readonly once: (stands: () => boolean | Promise<boolean>) => Promise<void>;
  /** How often the app asks its workspace during `act`, once it is done with what came before. */
  readonly asksIn: (act: () => Promise<void>) => Promise<number>;
  /** What the error log was told of the ends of helpers. */
  readonly unsaved: unknown[];
}

/** `workspace` with what the app asks of it counted. */
function counts(workspace: Workspace) {
  const asks: Promise<unknown>[] = [];
  const idle = async () => {
    for (let count = -1; count < asks.length; await setImmediate()) {
      count = asks.length;
      await Promise.allSettled(asks);
    }
  };
  const counted: Workspace = (effect) => {
    const asked = workspace(effect);
    asks.push(asked);
    return asked;
  };
  const asksIn: Asked["asksIn"] = async (act) => {
    await idle();
    const before = asks.length;
    await act();
    return asks.length - before;
  };
  return { counted, asksIn };
}

/** An application whose helpers end as `end` says, with the `runs` before the person asks. */
const asking = (end: FakeEnd, body: (asked: Asked) => Promise<void>, runs = 1) =>
  inWorkspace(async (workspace, folder) => {
    const made: Asked["made"] = [];
    let heard = Promise.withResolvers<void>();
    const unsaved: unknown[] = [];
    const { counted, asksIn } = counts(workspace);
    const { options, application, link } = await setup(counted, folder, (_c, ownSetup, picked) => {
      made.push({ ownSetup, ...(picked && { picked }) });
      return fakeHarness([], end);
    });
    const jobs = jobRuns({
      ...options,
      cleanupFailed: (error) => void unsaved.push(error),
      changed: () => {
        heard.resolve();
        heard = Promise.withResolvers();
      },
    });
    for (let run = 0; run < runs; run += 1)
      await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const services: PickServices & { readonly runs: JobRuns } = {
      workspace,
      runs: jobs,
      settings: () => SETTINGS,
      agentOf: (picked) => runAgent(folder, SETTINGS, picked),
      piLevels: () => undefined,
      cliListed: (model) => model === "claude/opus",
      cliLevels: () => ["low", "high"],
      directModels: new Map(),
    };
    const helpers = async () => (await workspace(helpersOf(application))).map(({ state }) => state);
    await body({
      workspace,
      application,
      link,
      folder,
      jobs,
      made,
      helpers,
      ask: (text, to = "claude") =>
        askHelper(services, { application: String(application), text, agent: OPUS, to }),
      once: async (stands) => {
        // Taken before the read, so a change that comes during it still ends the wait.
        for (let next = heard; !(await stands()); next = heard) await next.promise;
      },
      asksIn,
      unsaved,
    });
    await jobs.quit();
  });

void test("the person's helper runs on the model they named, locked down, and starts no turn", () =>
  asking({ says: "Three years is enough." }, async (at) => {
    assert.equal(await at.ask("Is three years enough?"), "asked");
    await at.once(async () => (await at.helpers()).includes("finished"));
    const [helper] = await at.workspace(helpersOf(at.application));
    assert.deepEqual(
      [helper?.asker, helper?.task, helper?.state, helper?.result, helper?.agent?.cli],
      ["person", "Is three years enough?", "finished", "Three years is enough.", "claude"],
    );
    assert.deepEqual(at.made, [{ ownSetup: false, picked: { cliModel: "claude/opus" } }]);
    const runs = await at.workspace(runsOf(at.application));
    assert.equal(runs.length, 1, "no turn of the application started");
  }));

void test("an ask names whom it tells, and one before any run or past the limit starts nothing", async () => {
  await asking({ waits: true }, async (at) => {
    assert.equal(await at.ask("Is it enough?", "codex:own"), "changed");
    for (let count = 0; count < 5; count += 1) assert.equal(await at.ask("Why?"), "asked");
    assert.equal(await at.ask("One more?"), "limit");
    assert.equal((await at.helpers()).length, 5);
  });
  // Two at once for the last place get one place and one plain answer.
  await asking({ waits: true }, async (at) => {
    for (let count = 0; count < 4; count += 1) await at.ask("Why?");
    const both = await Promise.all([at.ask("One more?"), at.ask("And one more?")]);
    assert.deepEqual(both.toSorted(), ["asked", "limit"]);
  });
  await asking(
    {},
    async (at) => {
      assert.equal(await at.ask("Is it enough?"), "noRun");
      assert.deepEqual(await at.helpers(), []);
    },
    0,
  );
});

void test("the person's Stop ends the turn and every helper of theirs, and one on a helper ends it alone", () =>
  asking({ waits: true }, async (at) => {
    const turn = at.jobs.turnThenFit({
      application: at.application,
      link: at.link,
      turn: words(at.link),
      tools: emptyServer,
    });
    await at.once(() => at.jobs.working(at.application));
    await at.ask("Is it enough?");
    await at.ask("Why?");
    const [first] = await at.workspace(helpersOf(at.application));
    assert.ok(first);
    await at.jobs.stopHelper(at.application, first.id);
    assert.deepEqual(await at.helpers(), ["byPerson", "working"]);
    assert.ok(at.jobs.working(at.application));
    await at.jobs.stop(at.application);
    await turn;
    assert.deepEqual(await at.helpers(), ["byPerson", "turnEnded"]);
    // The next ask starts as usual.
    assert.equal(await at.ask("And now?"), "asked");
  }));

void test("a quit keeps the person's helper as cut off by it, and a delete waits for its end", async () => {
  await asking({ waits: true }, async (at) => {
    await at.ask("Is it enough?");
    await at.jobs.quit();
    assert.deepEqual(await at.helpers(), ["appClosed"]);
    assert.equal(await at.ask("And now?"), "changed");
  });
  await asking({ waits: true }, async (at) => {
    await at.ask("Is it enough?");
    await at.jobs.remove(at.application, async () => {
      assert.deepEqual(await at.helpers(), ["turnEnded"]);
      await at.workspace(
        deleteApplication(at.folder, at.application, tempFolder("helper-runs-aside")),
      );
    });
  });
});

void test("a helper asked while a Stop waits for the others is still in reach of every later one", async () => {
  const [begun, stopped, ending] = [0, 0, 0].map(() => Promise.withResolvers<void>());
  assert.ok(begun && stopped && ending);
  const slow: FakeEnd = {
    waits: true,
    starts: async () => begun.resolve(),
    halted: () => {
      stopped.resolve();
      return ending.promise;
    },
  };
  await asking(slow, async (at) => {
    await at.ask("Is it enough?");
    await begun.promise;
    const stopping = at.jobs.stop(at.application);
    await stopped.promise;
    assert.equal(await at.ask("Why?"), "asked");
    ending.resolve();
    await stopping;
    assert.deepEqual(await at.helpers(), ["turnEnded", "working"]);
    const [, late] = await at.workspace(helpersOf(at.application));
    assert.ok(late);
    await at.jobs.stopHelper(at.application, late.id);
    assert.deepEqual(await at.helpers(), ["turnEnded", "byPerson"]);
  });
});

void test("a helper whose end a Stop could not save is stopped by its own Stop later", () =>
  asking({ waits: true }, async (at) => {
    await at.ask("Is it enough?");
    await at.workspace(refuseEnds);
    await at.jobs.stop(at.application);
    assert.deepEqual(await at.helpers(), ["working"]);
    await at.workspace(allowEnds);
    const [helper] = await at.workspace(helpersOf(at.application));
    assert.ok(helper);
    await at.jobs.stopHelper(at.application, helper.id);
    assert.deepEqual(await at.helpers(), ["byPerson"]);
  }));

void test("a helper of the person whose end is kept leaves nothing for a later Stop to ask about", () =>
  asking({ says: "Three years is enough." }, async (at) => {
    const stops = () => at.asksIn(() => at.jobs.stop(at.application));
    const none = await stops();
    for (let count = 1; count <= 3; count += 1) {
      assert.equal(await at.ask("Is it enough?"), "asked");
      await at.once(
        async () => (await at.helpers()).filter((it) => it === "finished").length === count,
      );
    }
    assert.equal(await stops(), none);
    assert.deepEqual(at.unsaved, []);
  }));

void test("a helper whose own end could not be saved is told to the error log once, and Stop ends it", async () => {
  const [begun, ends] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const slow: FakeEnd = {
    says: "Three years is enough.",
    starts: () => {
      begun.resolve();
      return ends.promise;
    },
  };
  await asking(slow, async (at) => {
    await at.ask("Is it enough?");
    await begun.promise;
    await at.workspace(refuseEnds);
    ends.resolve();
    await at.once(() => at.unsaved.length > 0);
    await at.asksIn(async () => {});
    assert.deepEqual(await at.helpers(), ["working"]);
    assert.equal(at.unsaved.length, 1);
    await at.workspace(allowEnds);
    const [helper] = await at.workspace(helpersOf(at.application));
    assert.ok(helper);
    await at.jobs.stopHelper(at.application, helper.id);
    assert.deepEqual(await at.helpers(), ["byPerson"]);
  });
});

void test("a Stop on a helper of the person is theirs alone, and no turn's helpers are asked", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application } = await setup(workspace, folder, () =>
      fakeHarness([], { waits: true }),
    );
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const quitting = {
      now: false,
      turns: new Set<Promise<unknown>>(),
      ofJob: new Map<Promise<unknown>, number>(),
      deleted: new Set<number>(),
    };
    const beside = personHelpers(options, quitting);
    const agent = runAgent(folder, SETTINGS, undefined);
    assert.equal(await beside.ask(application, "Is it enough?", agent), "asked");
    const [helper] = await workspace(helpersOf(application));
    assert.ok(helper);
    assert.equal(await beside.stopOne(application, helper.id), true);
    assert.equal(await beside.stopOne(application, helper.id), false, "it is let go of");
  }));
