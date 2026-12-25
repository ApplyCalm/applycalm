// The posting watch on a real workspace file and a real local server (ARCHITECTURE §6.3; PRD,
// Journey B step 10): the daily check asks only about a posting due, and a closed one settles its
// application. Claude chose these while the owner was away (PROGRESS, Questions 24).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { Effect, Layer } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { TestClock } from "effect/testing";
import { postingWatch, type PostingWatchOptions } from "../../src/main/posting-watch.ts";
import { failingServer } from "../failing-server.ts";
import { testFolder } from "./folder.ts";
import { allowLocalSite } from "./local-sites.ts";

// Made-up data only (AGENTS.md, rule 8). 2026-12-03 at 14:00 UTC.
const NOW = Date.UTC(2026, 11, 3, 14, 0);
const HOUR = 60 * 60 * 1000;

/** Each path's answer, which a test changes as a posting closes, and every path asked. */
const answers = new Map<string, number>();
const asked: string[] = [];

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error("No port"));
      else resolve(address.port);
    });
  });
}
const server = createServer((request, response) => {
  const path = request.url ?? "/";
  asked.push(path);
  response.writeHead(answers.get(path) ?? 200).end("<!doctype html><title>Orchard Lane</title>");
});
const port = await listen(server);
// This server is on this computer, so it answers as a test build's own site.
allowLocalSite(`http://127.0.0.1:${String(port)}`);
after(() => {
  server.closeAllConnections();
  server.close();
});
// Made once the server listens, so its removal comes after the server has closed.
const runs = testFolder("posting-watch");

/** A workspace in a new folder whose clock reads `clock.now`, as the app's own runs work in it. */
function workspaceAt(clock: { now: number }) {
  const folder = mkdtempSync(join(runs, "posting-watch-"));
  return <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
    Effect.runPromise(
      TestClock.setTime(clock.now).pipe(
        Effect.andThen(effect),
        Effect.provide(Layer.merge(storageLayer(folder), TestClock.layer())),
      ),
    );
}

/** A computer on which nothing makes the check wait, and a check once a day. */
const FREE = { mayRun: async () => true, checkDays: () => 1 };

/** A watch of a new workspace, with the applications it settled and told the page about. */
function watched(
  clock: { now: number },
  playbooks: readonly Playbook[] = [],
  background: PostingWatchOptions["background"] = FREE,
) {
  const workspace = workspaceAt(clock);
  const settled: number[] = [];
  const changed: number[] = [];
  const watch = postingWatch({
    workspace,
    playbooks,
    background,
    settle: async (application) => {
      settled.push(application);
    },
    changed: (application) => changed.push(application),
  });
  const job = (path: string) =>
    workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: `http://127.0.0.1:${String(port)}${path}`,
        status: "in_progress",
      }),
    );
  const states = async () =>
    (await workspace(listApplications))
      .toSorted((a, b) => a.id - b.id)
      .map(({ status, postingState, postingClosedAt }) => ({
        status,
        postingState,
        postingClosedAt,
      }));
  return { workspace, watch, settled, changed, job, states };
}

const timesAsked = (path: string) => asked.filter((seen) => seen === path).length;

for (const mode of ["opened", "sweep"] as const) {
  void test(`a failed notification cannot leave a closed posting active during ${mode}`, async () => {
    const { workspace, job } = watched({ now: NOW });
    const path = "/notify/" + mode;
    const id = await job(path);
    answers.set(path, 410);
    const failed = new Error("Cannot notify the page");
    const settled: number[] = [];
    const watch = postingWatch({
      workspace,
      playbooks: [],
      background: FREE,
      changed: () => {
        throw failed;
      },
      settle: async (application) => {
        settled.push(application);
      },
    });
    await assert.rejects(mode === "opened" ? watch.opened(id) : watch.sweep(), failed);
    assert.deepEqual(settled, [id]);
    await watch.opened(id);
    assert.equal(timesAsked(path), 1);
  });
}

void test("the daily check stops asking sites when it cannot record the answers", async () => {
  const { workspace, watch, job } = watched({ now: NOW });
  await job("/unwritable/first");
  await job("/unwritable/second");
  await workspace(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TRIGGER refuse_posting BEFORE UPDATE OF posting_checked_at ON applications
                   BEGIN SELECT RAISE(ABORT, 'Cannot save posting'); END`;
    }),
  );
  await assert.rejects(watch.sweep(), SqlError.isSqlError);
  assert.equal(timesAsked("/unwritable/first"), 1);
  assert.equal(timesAsked("/unwritable/second"), 0);
});

void test("a failed shutdown on one closed posting still lets the daily check settle the next", async () => {
  const { workspace, job } = watched({ now: NOW });
  const first = await job("/sweep/first");
  const second = await job("/sweep/second");
  answers.set("/sweep/first", 410);
  answers.set("/sweep/second", 410);
  const settled: number[] = [];
  const watch = postingWatch({
    workspace,
    playbooks: [],
    background: FREE,
    changed: () => undefined,
    settle: async (application) => {
      settled.push(application);
      if (settled.length === 1) await (await failingServer()).stop();
    },
  });
  await assert.rejects(watch.sweep(), /Failed to close tools/);
  assert.deepEqual(
    settled.toSorted((a, b) => a - b),
    [first, second],
  );
});

void test("the daily check asks about each posting once a day, and settles one that closed", async () => {
  const clock = { now: NOW };
  const { watch, settled, changed, job, states } = watched(clock);
  const closing = await job("/daily/closing");
  await job("/daily/open");
  await watch.sweep();
  assert.deepEqual([timesAsked("/daily/closing"), timesAsked("/daily/open")], [1, 1]);
  answers.set("/daily/closing", 410);
  clock.now = NOW + 23 * HOUR;
  await watch.sweep();
  assert.deepEqual([timesAsked("/daily/closing"), timesAsked("/daily/open")], [1, 1]);
  clock.now = NOW + 24 * HOUR;
  await watch.sweep();
  assert.deepEqual([timesAsked("/daily/closing"), timesAsked("/daily/open")], [2, 2]);
  const closedAt = new Date(NOW + 24 * HOUR).toISOString();
  assert.deepEqual(await states(), [
    { status: "in_progress", postingState: "closed", postingClosedAt: closedAt },
    { status: "in_progress", postingState: "open", postingClosedAt: null },
  ]);
  assert.deepEqual([settled, changed], [[closing], [closing]]);
  clock.now = NOW + 72 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/daily/closing"), 2, "a closed posting was asked about again");
});

void test("a posting closed as its system's playbook says settles, and another site's same answer does not", async () => {
  const playbook: Playbook = {
    id: "orchard",
    name: "Orchard",
    version: 1,
    status: "draft",
    url_patterns: ["127.0.0.1:*/orchard/*"],
    tier: "community",
    requires_login: false,
    form_shape: "single_page",
    allowed_buttons: [],
    submit_request_patterns: [],
    posting_closed: [{ status: 403 }],
    guidance: "## Overview",
  };
  const { watch, settled, job } = watched({ now: NOW }, [playbook]);
  const closed = await job("/orchard/1");
  await job("/elsewhere/1");
  answers.set("/orchard/1", 403);
  answers.set("/elsewhere/1", 403);
  await watch.sweep();
  assert.deepEqual(settled, [closed]);
});

void test("opening an application asks about its posting at once, though it is not due", async () => {
  const clock = { now: NOW };
  const { watch, settled, job, states } = watched(clock);
  const application = await job("/opened");
  await watch.sweep();
  answers.set("/opened", 404);
  clock.now = NOW + HOUR;
  await watch.opened(application);
  assert.equal(timesAsked("/opened"), 2);
  assert.deepEqual(await states(), [
    {
      status: "in_progress",
      postingState: "closed",
      postingClosedAt: new Date(NOW + HOUR).toISOString(),
    },
  ]);
  assert.deepEqual(settled, [application]);
  await watch.opened(application);
  assert.equal(timesAsked("/opened"), 2, "a closed posting was asked about again");
});

void test("a posting that closed after the person applied only keeps the day", async () => {
  const clock = { now: NOW };
  const { workspace, watch, settled, changed, job, states } = watched(clock);
  const application = await job("/applied");
  await workspace(moveApplication(application, "applied"));
  answers.set("/applied", 410);
  await watch.opened(application);
  assert.deepEqual(await states(), [
    { status: "applied", postingState: "closed", postingClosedAt: new Date(NOW).toISOString() },
  ]);
  assert.deepEqual([settled, changed], [[], [application]]);
});

void test("two checks of one posting at once send one request", async () => {
  const clock = { now: NOW };
  const { watch, job } = watched(clock);
  const application = await job("/twice");
  await Promise.all([watch.opened(application), watch.opened(application), watch.sweep()]);
  assert.equal(timesAsked("/twice"), 1);
});

void test("a check that waits asks nothing, opening the application still asks, and the next check catches up", async () => {
  const clock = { now: NOW };
  let free = false;
  const background = { mayRun: async () => free, checkDays: () => 1 };
  const { watch, settled, job } = watched(clock, [], background);
  const opened = await job("/waits/opened");
  const closing = await job("/waits/closing");
  answers.set("/waits/closing", 410);
  await watch.sweep();
  assert.deepEqual([timesAsked("/waits/opened"), timesAsked("/waits/closing")], [0, 0]);
  await watch.opened(opened);
  assert.deepEqual([timesAsked("/waits/opened"), timesAsked("/waits/closing")], [1, 0]);
  assert.deepEqual(settled, []);
  free = true;
  await watch.sweep();
  assert.deepEqual([timesAsked("/waits/opened"), timesAsked("/waits/closing")], [1, 1]);
  assert.deepEqual(settled, [closing]);
});

void test("a check that has to wait halfway asks about no further posting", async () => {
  let looks = 0;
  // The screen locks once the first posting was asked about.
  const background = { mayRun: async () => (looks += 1) === 1, checkDays: () => 1 };
  const { watch, job } = watched({ now: NOW }, [], background);
  await job("/halfway/first");
  await job("/halfway/second");
  await watch.sweep();
  assert.deepEqual([timesAsked("/halfway/first"), timesAsked("/halfway/second")], [1, 0]);
});

void test("the check runs as often as the person chose, or only when they open the application", async () => {
  const clock = { now: NOW };
  let days = 3;
  const background = { mayRun: async () => true, checkDays: () => days };
  const { watch, job } = watched(clock, [], background);
  const application = await job("/often");
  await watch.sweep();
  clock.now = NOW + 71 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/often"), 1);
  clock.now = NOW + 72 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/often"), 2);
  days = 0;
  clock.now = NOW + 1000 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/often"), 2);
  await watch.opened(application);
  assert.equal(timesAsked("/often"), 3);
});

void test("a check asked for while one runs starts after it, so two never ask at once", async () => {
  let looks = 0;
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const background = {
    mayRun: async () => {
      looks += 1;
      await held;
      return true;
    },
    checkDays: () => 1,
  };
  const { watch, job } = watched({ now: NOW }, [], background);
  await job("/one/first");
  await job("/one/second");
  const opened = await job("/one/opened");
  const sweeps = [watch.sweep(), watch.sweep()];
  // Long enough for the second check to begin, had it not waited for the first.
  await watch.opened(opened);
  assert.equal(looks, 1);
  release();
  await Promise.all(sweeps);
  assert.deepEqual([timesAsked("/one/first"), timesAsked("/one/second")], [1, 1]);
});
