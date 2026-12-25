// The posting watch on a real workspace file and a real local server (ARCHITECTURE §6.3; PRD,
// Journey B step 10): the daily check asks only about a posting due, and a closed one settles its
// application. Claude chose these while the owner was away (PROGRESS, Questions 24).
import assert from "node:assert/strict";
import { test } from "node:test";
import { moveApplication } from "@applycalm/core/tracking";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { Effect } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { postingWatch } from "../../src/main/posting-watch.ts";
import { failingServer } from "../failing-server.ts";
import { answers, FREE, HOUR, NOW, timesAsked, watched } from "./posting-site.ts";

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
