import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { moveApplication } from "@applycalm/core/tracking";
import { startHelperRun } from "@applycalm/core/helpers";
import { keepMessageStarts } from "@applycalm/core/messages";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, ManagedRuntime, Layer } from "effect";
import { TestClock } from "effect/testing";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { SqlClient, SqlError, Statement } from "effect/sql";
import { errorLog } from "../../src/main/error-log.ts";
import { stopTurn } from "../../src/main/job-cleanup.ts";
import { jobTurnOf, type NextTurns, turnThenFit } from "../../src/main/job-next.ts";
import { jobRuns, nextTurnsOf, type JobRunOptions } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { failingServer } from "../failing-server.ts";

import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";

async function setup(workspace: Workspace, folder: string, harness: JobRunOptions["harness"]) {
  const link = "https://orchard-lane.example/jobs/1";
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: link,
      status: "in_progress",
    }),
  );
  const options: JobRunOptions = {
    takeFailed: (error) => {
      throw error;
    },
    cleanupFailed: (error) => {
      throw error;
    },
    workspace,
    folder,
    runs: folder,
    harness,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: () => assert.fail("This turn has no browser tools"),
    changed: (id) => assert.equal(id, application),
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  };
  return { options, application, link };
}

async function withFailedClose(
  workspace: Workspace,
  folder: string,
  harness: JobRunOptions["harness"],
) {
  const { options, application, link } = await setup(workspace, folder, harness);
  const jobs = jobRuns(options);
  const turn = jobs.turnThenFit({
    application,
    link,
    tools: failingServer,
    turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
  });
  return { jobs, application, turn };
}

const refuseEnd = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse_end BEFORE UPDATE OF state ON agent_runs
              BEGIN SELECT RAISE(ABORT, 'Cannot save run'); END`;
});

for (const stage of ["startup", "harness", "save", "harness and save"]) {
  void test(`a failed tool close preserves errors during ${stage} and removes the turn folder`, () =>
    inWorkspace(async (workspace, folder) => {
      const failure = new Error("Harness failed");
      if (stage.includes("save")) await workspace(refuseEnd);
      const { jobs, application, turn } = await withFailedClose(workspace, folder, () => {
        if (stage === "startup") throw failure;
        return fakeHarness([], stage.includes("harness") ? { fails: failure } : {});
      });
      const error = await turn.then(
        () => assert.fail("Expected shutdown failure"),
        (cause: unknown) => cause,
      );
      assert.equal(jobs.working(application), false);
      assert.deepEqual(
        readdirSync(folder).filter((name) => name.startsWith("job-")),
        [],
      );
      if (!stage.includes("save"))
        assert.equal((await workspace(runsOf(application)))[0]?.state, "failed");
      assert.ok(error instanceof AggregateError);
      if (stage === "harness and save") {
        const [first, save, close] = error.errors;
        assert.equal(first, failure);
        assert.ok(SqlError.isSqlError(save));
        assert.match(String(close), /Failed to close tools/);
        return;
      }
      assert.equal(error.errors.length, 2);
      if (stage === "save") assert.ok(SqlError.isSqlError(error.errors[0]));
      else assert.equal(error.errors[0], failure);
      assert.match(String(error.errors[1]), /Failed to close tools/);
    }));
}

for (const action of ["close posting", "archive", "quit"]) {
  void test(`${action} completes despite a failed tool close`, () =>
    inWorkspace(async (workspace, folder) => {
      const ready = Promise.withResolvers<void>();
      const { jobs, application, turn } = await withFailedClose(workspace, folder, () =>
        fakeHarness([], { waits: true, released: async () => ready.resolve() }),
      );
      await Promise.race([ready.promise, turn]);
      const tab = 19;
      if (action !== "quit") tabOwners.bindPrimary(tab, application);
      const log = errorLog(join(folder, "errors.log"));
      const reported = (error: unknown) => {
        assert.match(String(error), /Failed to close tools/);
        log.write(error, "unhandledRejection", new Date());
        return true;
      };
      const stop = async () => {
        if (action === "quit") return assert.rejects(jobs.quit(), reported);
        if (action === "close posting") {
          await workspace(keepPostingAnswer(application, "closed"));
          return assert.rejects(jobs.settle(application), reported);
        }
        const move = () => workspace(moveApplication(application, "archived"));
        assert.equal(await jobs.leaveWork(application, move, () => true), true);
        assert.equal(await workspace(statusOf(application)), "archived");
      };
      try {
        await Promise.all([assert.rejects(turn, reported), stop()]);
        if (action !== "quit") assert.equal(tabOwners.ownerOf(tab), undefined);
        assert.equal(log.seen()?.count, 1);
        const end = (await workspace(runsOf(application)))[0]?.events.at(-1);
        const reason =
          action === "quit" ? "stopped" : action === "archive" ? "byPerson" : "postingClosed";
        assert.equal(end?.kind === "ended" ? end.reason : undefined, reason);
      } finally {
        tabOwners.forget(tab);
      }
    }));
}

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

void test("a failed child update still lets a successful parent continue", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application, link } = await setup(workspace, folder, () => fakeHarness([]));
    const reported: unknown[] = [];
    const runs = sharedRuns(
      { ...options, cleanupFailed: (error: unknown) => reported.push(error) },
      readerManager(options.tab, options.changed),
    );
    const { next } = nextTurnsOf(runs, oneAtATime());
    const completed = await next.runTurn({
      application,
      link,
      turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: async ({ run }) => {
        await workspace(startHelperRun(run, { harness: "codex" }));
        await workspace(
          Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            yield* sql`CREATE TRIGGER refuse_child BEFORE UPDATE OF state ON agent_runs
            WHEN OLD.parent_run_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'Child update failed'); END`;
          }),
        );
        return serveTools(Layer.empty);
      },
    });
    assert.equal(completed, true);
    assert.equal(reported.length, 1);
    assert.ok(SqlError.isSqlError(reported[0]));
  }));

void test("Quit and a failed save log the shutdown failure once in either order", () =>
  inWorkspace(async (workspace, folder) => {
    await workspace(refuseEnd);
    const ready = Promise.withResolvers<void>();
    const { jobs, turn } = await withFailedClose(workspace, folder, () =>
      fakeHarness([], { waits: true, released: async () => ready.resolve() }),
    );
    await Promise.race([ready.promise, turn]);
    const [quit, end] = await Promise.allSettled([jobs.quit(), turn]);
    assert.equal(quit.status, "rejected");
    assert.equal(end.status, "rejected");
    for (const first of [true, false]) {
      const log = errorLog(join(folder, first ? "quit.log" : "turn.log"));
      for (const result of first ? [quit, end] : [end, quit])
        log.write(result.reason, "unhandledRejection", new Date());
      const text = readFileSync(log.file, "utf8");
      assert.equal(text.match(/Failed to close tools/g)?.length, 1);
      assert.match(text, /Cannot save run/);
      assert.equal(log.seen()?.count, 2);
    }
  }));

const words = (url: string) => jobTurn(url, { messages: [], newMessages: [], appLanguage: "en" });

const emptyServer = () => serveTools(Layer.empty);

function slowClose(fail: boolean) {
  const closing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const tools = async () => {
    const server = await emptyServer();
    const stop = async () => {
      await server.stop();
      closing.resolve();
      await release.promise;
      if (fail) await (await failingServer()).stop();
    };
    return { ...server, stop };
  };
  return { tools, closing: closing.promise, release: release.resolve };
}

for (const fail of [true, false]) {
  const result = fail ? "fails" : "succeeds";
  void test(`a newer Stop still holds when an earlier tool close ${result}`, () =>
    inWorkspace(async (workspace, folder) => {
      const ready = Promise.withResolvers<void>();
      let starts = 0;
      const { options, application, link } = await setup(workspace, folder, () => {
        starts += 1;
        if (starts === 2)
          return fakeHarness([], { waits: true, released: async () => ready.resolve() });
        return fakeHarness([]);
      });
      const errors: unknown[] = [];
      let now = 0;
      const timed: Workspace = (effect) =>
        workspace(
          TestClock.setTime(now).pipe(Effect.andThen(effect), Effect.provide(TestClock.layer())),
        );
      const runs = sharedRuns(
        { ...options, workspace: timed, cleanupFailed: (error) => errors.push(error) },
        readerManager(options.tab, options.changed),
      );
      const { next } = nextTurnsOf(runs, oneAtATime());
      const runIfIdle: NextTurns["runIfIdle"] = (scope) => {
        assert.ok("link" in scope);
        return next.runIfIdle({ ...scope, tools: emptyServer });
      };
      const { tools, closing, release } = slowClose(fail);
      const first = turnThenFit(
        { ...next, runIfIdle },
        { application, link, turn: words(link), tools },
      );
      try {
        await Promise.race([closing, first]);
        now += 1000;
        assert.equal(await timed(keepMessageStarts(application, "Check the location.")), true);
        now += 1000;
        const second = next.runTurn({
          application,
          link,
          turn: jobTurnOf(next, application, link),
          tools: emptyServer,
        });
        await Promise.race([ready.promise, second]);
        await stopTurn(runs, application, "byPerson");
        assert.equal(await second, false);
      } finally {
        release();
        await first;
      }
      assert.equal(errors.length, fail ? 1 : 0);
      assert.equal(starts, 2);
      const end = (await workspace(runsOf(application))).at(-1)?.events.at(-1);
      assert.equal(end?.kind === "ended" && end.reason, "byPerson");
    }));
}

for (const archiveFirst of [true, false]) {
  const action = archiveFirst ? "a superseded Archive" : "switching jobs";
  void test(`${action} lets the next application start after a failed stop`, () =>
    inWorkspace(async (workspace, folder) => {
      const ready = Promise.withResolvers<void>();
      let first = true;
      const { options, application, link } = await setup(workspace, folder, () => {
        if (!first) return fakeHarness([]);
        first = false;
        return fakeHarness([], { waits: true, released: async () => ready.resolve() });
      });
      const secondLink = "https://orchard-lane.example/jobs/2";
      const second = await workspace(
        addApplication({
          company: null,
          roleTitle: null,
          location: null,
          sourceUrl: secondLink,
          status: "in_progress",
        }),
      );
      const jobs = jobRuns({
        ...options,
        changed: (id) => assert.ok(id === application || id === second),
      });
      const running = jobs.turnThenFit({
        application,
        link,
        turn: words(link),
        tools: failingServer,
      });
      await Promise.race([ready.promise, running]);
      let calls = 0;
      const archive = archiveFirst
        ? jobs.leaveWork(
            application,
            () => assert.fail("Stale Archive"),
            () => ++calls === 1,
          )
        : undefined;
      const next = jobs.turnThenFit({
        application: second,
        link: secondLink,
        turn: words(secondLink),
        tools: () => serveTools(Layer.empty),
      });
      const [kept] = await Promise.all([
        archive,
        assert.rejects(running, /Failed to close tools/),
        next,
      ]);
      if (archiveFirst) assert.equal(kept, false);
      const end = (await workspace(runsOf(application)))[0]?.events.at(-1);
      assert.equal(
        end?.kind === "ended" ? end.reason : undefined,
        archiveFirst ? "byPerson" : "otherApplication",
      );
      assert.equal((await workspace(runsOf(second)))[0]?.state, "ended");
    }));
}

void test("a newer status choice during the status read supersedes Archive", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application } = await setup(workspace, folder, () => fakeHarness([]));
    let latest = true;
    const chooseAgain: Statement.Transformer = (statement) =>
      Effect.sync(() => {
        if (statement.compile()[0].includes("SELECT status FROM applications")) latest = false;
        return statement;
      });
    const jobs = jobRuns({
      ...options,
      workspace: (effect) =>
        workspace(effect.pipe(Effect.provideService(Statement.CurrentTransformer, chooseAgain))),
    });
    const archive = () => workspace(moveApplication(application, "archived"));
    assert.equal(await jobs.leaveWork(application, archive, () => latest), false);
    assert.equal(await workspace(statusOf(application)), "in_progress");
  }));

for (const working of [false, true]) {
  const stage = working ? "harness launch" : "run creation";
  void test(`a failed notification at ${stage} leaves no active turn`, () =>
    inWorkspace(async (workspace, folder) => {
      const { options, application, link } = await setup(workspace, folder, () => fakeHarness([]));
      const failure = new Error("Cannot notify the workspace");
      let sent = false;
      const jobs = jobRuns({
        ...options,
        changed: (id) => {
          if (!sent && jobs.working(id) === working) {
            sent = true;
            throw failure;
          }
        },
      });
      const running = jobs.turnThenFit({
        application,
        link,
        turn: words(link),
        tools: () => serveTools(Layer.empty),
      });
      await assert.rejects(running, failure);
      assert.equal(jobs.working(application), false);
      assert.equal((await workspace(runsOf(application)))[0]?.state, "failed");
      assert.deepEqual(
        readdirSync(folder).filter((name) => name.startsWith("job-")),
        [],
      );
    }));
}
