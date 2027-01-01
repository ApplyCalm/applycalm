// The job scout on a real workspace file and a real local server that stands for every system
// (ARCHITECTURE §6.4): what it asks for and how often, what it makes of an answer, and what a
// found job starts. The feeds are made up (AGENTS.md, rule 8), and no system is ever asked.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import {
  changeWords,
  employersDue,
  listEmployers,
  storedEmployers,
} from "@applycalm/core/followed-employers";
import { PlaceOf } from "@applycalm/core/job-standing";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { TestClock } from "effect/testing";
import { jobScout } from "../../src/main/job-scout.ts";
import { MOST_JOBS, placeOn } from "../../src/main/job-systems.ts";
import { testFolder } from "./folder.ts";
import {
  answers,
  feedOf,
  heard,
  listOf,
  open,
  posts,
  standIn,
  timesAsked,
} from "./job-scout-setup.ts";

// 2026-12-03 at 14:00 UTC.
const NOW = Date.UTC(2026, 11, 3, 14, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LIMIT = { timeout: 20_000 };

const runs = testFolder("job-scout");

/** Has the workspace refuse to write when a list may be asked for next. */
const refusesDue = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse BEFORE UPDATE OF due_at ON followed_employers
               BEGIN SELECT RAISE(ABORT, 'Cannot save'); END`;
});

/** A scout of a new workspace whose clock reads `clock.now`, what it started and what failed. */
function scouting(clock: { now: number }, fails = false) {
  const failures: unknown[] = [];
  /** Its step runs once, after the scout read `read` and before it goes on with that. */
  const between: { read?: unknown; step?: () => Promise<void> } = {};
  const folder = mkdtempSync(join(runs, "job-scout-"));
  const placeOf = placeOn(standIn);
  const workspace = async <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) => {
    const answer = await Effect.runPromise(
      TestClock.setTime(clock.now).pipe(
        Effect.andThen(Effect.provideService(effect, PlaceOf, placeOf)),
        Effect.provide(Layer.merge(storageLayer(folder), TestClock.layer())),
      ),
    );
    const { step } = between;
    if (Object.is(effect, between.read) && step !== undefined) {
      delete between.step;
      await step();
    }
    return answer;
  };
  const started: { readonly address: string; readonly role: string | null | undefined }[] = [];
  const scout = jobScout({
    workspace,
    standIn,
    changed: () => undefined,
    failed: (error) => failures.push(error),
    start: async (address, { roleTitle }) => {
      if (fails) throw new Error("The workspace is full");
      started.push({ address, role: roleTitle });
      const job = { company: null, location: null, status: "in_progress" } as const;
      const adds = addApplication({ ...job, roleTitle: roleTitle ?? null, sourceUrl: address });
      return { kind: "started", application: await workspace(adds) };
    },
  });
  const employer = async () => {
    const [first] = await workspace(listEmployers);
    assert.ok(first !== undefined);
    return first;
  };
  const titles = async () => (await employer()).jobs.map(({ title }) => title);
  /** Moves the clock and looks for the lists due then. */
  const sweepAt = async (at: number) => {
    clock.now = at;
    await scout.sweep();
  };
  return { workspace, scout, started, employer, titles, sweepAt, failures, between };
}

void test(
  "a followed employer's list is read at once, and only later jobs are new",
  LIMIT,
  async () => {
    const { scout, titles, employer, sweepAt } = scouting({ now: NOW });
    posts("daily", ["Garden Planner"]);
    assert.equal(await scout.follow(listOf("daily"), ""), true);
    await sweepAt(NOW);
    assert.equal((await employer()).readAt, new Date(NOW).toISOString());
    assert.deepEqual(await titles(), []);
    posts("daily", ["Garden Planner", "Orchard Keeper"]);
    await sweepAt(NOW + DAY - 1);
    assert.equal(timesAsked("daily"), 1);
    await sweepAt(NOW + DAY);
    assert.equal(timesAsked("daily"), 2);
    assert.deepEqual(await titles(), ["Orchard Keeper"]);
  },
);

void test(
  "a request says nothing about the person, and goes out one at a time",
  LIMIT,
  async () => {
    const { scout, workspace, sweepAt } = scouting({ now: NOW });
    const boards = ["alone-1", "alone-2", "alone-3"];
    for (const board of boards) posts(board, ["Garden Planner"]);
    open.most = 0;
    await Promise.all(boards.map((board) => scout.follow(listOf(board), "planner Leeds")));
    await Promise.all([sweepAt(NOW), sweepAt(NOW)]);
    assert.deepEqual(boards.map(timesAsked), [1, 1, 1]);
    assert.equal(open.most, 1);
    assert.equal((await workspace(listEmployers)).length, 3);
    const last = heard.findLast(({ path }) => path === feedOf("alone-3"))?.headers;
    assert.deepEqual(Object.keys(last ?? {}).toSorted(), [
      "accept",
      "accept-encoding",
      "accept-language",
      "connection",
      "host",
      "sec-fetch-mode",
      "user-agent",
    ]);
    assert.deepEqual([last?.["accept-language"], last?.["user-agent"]], ["*", "node"]);
  },
);

void test(
  "an address on no system with a public feed is not followed, and nothing is asked",
  LIMIT,
  async () => {
    const { scout, workspace } = scouting({ now: NOW });
    const before = heard.length;
    for (const address of [
      "https://www.linkedin.com/company/orchard-lane/jobs",
      "https://uk.indeed.com/cmp/orchard-lane/jobs",
      "https://careers.example.com/jobs",
      "Orchard Lane",
    ])
      assert.equal(await scout.follow(address, ""), false, address);
    assert.deepEqual(await workspace(listEmployers), []);
    assert.equal(heard.length, before);
  },
);

for (const [name, answer, problem, hours] of [
  ["a missing list", { status: 404 }, "gone", 48],
  ["a refusal", { status: 403 }, "refused", 48],
  ["a broken system", { status: 503 }, "noAnswer", 6],
  ["a page in place of the list", { body: "<!doctype html>" }, "unreadable", 48],
  ["a move to another address", { status: 302, location: "/elsewhere" }, "unreadable", 48],
  ["a list past the limit", { body: " ".repeat(10_000_001) }, "tooLong", 48],
] as const)
  void test(
    `${name} is kept in plain words and put off, and never asked for again at once`,
    LIMIT,
    async () => {
      const board = `miss-${problem}-${String(hours)}-${name.replaceAll(" ", "")}`;
      const { scout, employer, sweepAt } = scouting({ now: NOW });
      answers.set(feedOf(board), answer);
      await scout.follow(listOf(board), "");
      await sweepAt(NOW);
      await sweepAt(NOW);
      const missed = await employer();
      assert.deepEqual([missed.problem, missed.failed, missed.readAt], [problem, 1, null]);
      await sweepAt(NOW + hours * HOUR - 1);
      assert.equal(timesAsked(board), 1);
      assert.equal(heard.filter(({ path }) => path === "/elsewhere").length, 0);
      posts(board, ["Garden Planner"]);
      await sweepAt(NOW + hours * HOUR);
      assert.deepEqual([(await employer()).problem, timesAsked(board)], [null, 2]);
    },
  );

void test("a list of more jobs than the app keeps is said to be too long", LIMIT, async () => {
  const { scout, employer, sweepAt } = scouting({ now: NOW });
  posts(
    "huge",
    Array.from({ length: MOST_JOBS + 1 }, (_, at) => `Keeper ${String(at)}`),
  );
  await scout.follow(listOf("huge"), "");
  await sweepAt(NOW);
  assert.equal((await employer()).problem, "tooLong");
});

void test(
  "a system that refuses one list is not asked for another in the same round",
  LIMIT,
  async () => {
    const { scout, workspace, sweepAt } = scouting({ now: NOW });
    const lever = "/api.lever.co/v0/postings/strict-3?mode=json";
    posts("strict-1", []);
    posts("strict-2", []);
    answers.set(lever, { body: "[]" });
    await scout.follow(listOf("strict-1"), "");
    await scout.follow(listOf("strict-2"), "");
    await scout.follow("https://jobs.lever.co/strict-3", "");
    await sweepAt(NOW);
    const followed = await workspace(listEmployers);
    assert.deepEqual(followed.map(({ name }) => name).toSorted(), [
      "Strict 1",
      "Strict 2",
      "Strict 3",
    ]);
    assert.ok(followed.every(({ readAt }) => readAt !== null));
    answers.set(feedOf("strict-1"), { status: 429 });
    await sweepAt(NOW + DAY);
    assert.deepEqual(["strict-1", "strict-2"].map(timesAsked), [2, 1]);
    assert.equal(heard.filter(({ path }) => path === lever).length, 2);
    // The next round, an hour later, asks for the list that waited.
    await sweepAt(NOW + DAY + HOUR);
    assert.deepEqual(["strict-1", "strict-2"].map(timesAsked), [2, 2]);
  },
);

void test(
  "an employer followed again within the day is not asked for its list twice",
  LIMIT,
  async () => {
    const { scout, employer, sweepAt } = scouting({ now: NOW });
    posts("again", ["Garden Planner"]);
    await scout.follow(listOf("again"), "");
    await sweepAt(NOW);
    await scout.stop((await employer()).id);
    answers.set(feedOf("Again"), { body: '{"jobs":[]}' });
    await scout.follow(listOf("Again"), "");
    await sweepAt(NOW + HOUR);
    assert.deepEqual([timesAsked("again"), timesAsked("Again")], [1, 0]);
    assert.equal((await employer()).readAt, null);
    await sweepAt(NOW + DAY);
    assert.equal(timesAsked("Again"), 1);
  },
);

void test("a second press on the undo of a follow changes nothing", LIMIT, async () => {
  const { scout, workspace } = scouting({ now: NOW });
  posts("undone", []);
  const id = await scout.followJob([`${listOf("undone")}/jobs/1`], "Undone");
  assert.ok(id !== undefined);
  await Promise.all([scout.stop(id), scout.stop(id)]);
  assert.deepEqual(await workspace(listEmployers), []);
});

void test("the scout stops asking when it cannot keep what it asked", LIMIT, async () => {
  const { scout, workspace, sweepAt } = scouting({ now: NOW });
  posts("full-1", []);
  posts("full-2", []);
  await scout.follow(listOf("full-1"), "");
  await scout.follow(listOf("full-2"), "");
  await sweepAt(NOW);
  await workspace(refusesDue);
  await assert.rejects(sweepAt(NOW + DAY), SqlError.isSqlError);
  assert.deepEqual(["full-1", "full-2"].map(timesAsked), [1, 1]);
});

void test("a round of a new follow that fails is told, and the follow stays", LIMIT, async () => {
  const { scout, workspace, failures } = scouting({ now: NOW });
  posts("silent", []);
  await workspace(refusesDue);
  assert.equal(await scout.follow(listOf("silent"), ""), true);
  await assert.rejects(scout.sweep(), SqlError.isSqlError);
  assert.deepEqual(failures.map(SqlError.isSqlError), [true]);
  assert.deepEqual([(await workspace(listEmployers)).length, timesAsked("silent")], [1, 0]);
});

void test("two presses on Follow at once give one of them the undo", LIMIT, async () => {
  const { scout, workspace, between } = scouting({ now: NOW });
  posts("twice", []);
  const press = () => scout.followJob([`${listOf("twice")}/jobs/1`], "Twice");
  const ids: (number | undefined)[] = [];
  // The other press follows it after this one saw that nobody does.
  between.read = storedEmployers;
  between.step = async () => void ids.push(await press());
  ids.push(await press());
  const [employer] = await workspace(listEmployers);
  assert.deepEqual(
    ids.filter((id) => id !== undefined),
    [employer?.id],
  );
  await scout.sweep();
});

void test("an employer stopped as its turn comes is not asked", LIMIT, async () => {
  const { scout, workspace, sweepAt, employer, between } = scouting({ now: NOW });
  posts("late-stop", []);
  await scout.follow(listOf("late-stop"), "");
  await sweepAt(NOW);
  const { id } = await employer();
  between.read = employersDue;
  between.step = () => scout.stop(id);
  await sweepAt(NOW + DAY);
  assert.deepEqual([await workspace(listEmployers), timesAsked("late-stop")], [[], 1]);
});

void test("a list is too long by all it holds, also what its system hides", LIMIT, async () => {
  const { scout, employer, sweepAt } = scouting({ now: NOW });
  const feed = "/api.ashbyhq.com/posting-api/job-board/hides";
  const jobs = Array.from({ length: MOST_JOBS + 1 }, (_, at) => ({
    title: `Keeper ${String(at)}`,
    location: "Leeds",
    isListed: at > 0,
    jobUrl: `https://jobs.ashbyhq.com/hides/${crypto.randomUUID()}`,
  }));
  answers.set(feed, { body: JSON.stringify({ jobs }) });
  await scout.follow("https://jobs.ashbyhq.com/hides", "");
  await sweepAt(NOW);
  assert.equal((await employer()).problem, "tooLong");
  answers.set(feed, { body: JSON.stringify({ jobs: jobs.slice(1) }) });
  await sweepAt(NOW + 2 * DAY);
  assert.equal((await employer()).problem, null);
});

/** A scout with one new job, Orchard Keeper, of `board`. */
async function withNewJob(board: string, fails = false) {
  const scouted = scouting({ now: NOW }, fails);
  posts(board, ["Garden Planner"]);
  await scouted.scout.follow(listOf(board), "");
  await scouted.sweepAt(NOW);
  posts(board, ["Garden Planner", "Orchard Keeper"]);
  await scouted.sweepAt(NOW + DAY);
  const [job] = (await scouted.employer()).jobs;
  assert.ok(job !== undefined);
  return { ...scouted, job };
}

void test(
  "Start opens the job's page on the system once, with the title the list gave",
  LIMIT,
  async () => {
    const { workspace, scout, started, titles, job } = await withNewJob("starts");
    const both = await Promise.all([scout.start(job.id), scout.start(job.id)]);
    assert.deepEqual(both.map(({ kind }) => kind).toSorted(), ["gone", "started"]);
    assert.deepEqual(started, [
      { address: `${standIn}/boards.greenhouse.io/starts/jobs/2`, role: "Orchard Keeper" },
    ]);
    assert.deepEqual(await titles(), []);
    assert.deepEqual(await scout.start(job.id), { kind: "gone" });
    // Once they delete the application, the job is new again.
    await workspace(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`DELETE FROM applications`;
      }),
    );
    assert.deepEqual(await titles(), ["Orchard Keeper"]);
  },
);

void test("a job whose application could not start is still in the list", LIMIT, async () => {
  const { scout, titles, job } = await withNewJob("start-fails", true);
  await assert.rejects(scout.start(job.id), /The workspace is full/);
  assert.deepEqual(await titles(), ["Orchard Keeper"]);
});

void test("the words hide a job without asking for the list again", LIMIT, async () => {
  const { workspace, employer, titles } = await withNewJob("words");
  await workspace(changeWords((await employer()).id, "planner"));
  assert.deepEqual([await titles(), (await employer()).left], [[], 1]);
  assert.equal(timesAsked("words"), 2);
});

void test(
  "an application's employer is followed by its form's address, under its own name",
  LIMIT,
  async () => {
    const { workspace, scout, employer } = scouting({ now: NOW });
    const job = { roleTitle: null, location: null, status: "in_progress" } as const;
    const boardJob = "https://www.linkedin.com/jobs/view/1";
    const plain = await workspace(addApplication({ ...job, company: null, sourceUrl: boardJob }));
    const id = await workspace(
      addApplication({ ...job, company: "Orchard Lane & Sons", sourceUrl: boardJob }),
    );
    await workspace(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const form = `${standIn}/boards.greenhouse.io/from-form/jobs/4`;
        yield* sql`UPDATE applications SET apply_url = ${form} WHERE id = ${id}`;
      }),
    );
    posts("from-form", []);
    assert.equal(await scout.followState(plain), "none");
    assert.equal(await scout.followState(id), "open");
    await scout.followFrom(plain);
    await scout.followFrom(id);
    assert.equal(await scout.followState(id), "followed");
    const { name, board } = await employer();
    assert.deepEqual([name, board], ["Orchard Lane & Sons", "from-form"]);
    await scout.sweep();
  },
);
