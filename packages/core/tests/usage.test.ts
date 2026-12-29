// What the person's AI used, as the app keeps it for Settings' Usage page. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient, Statement } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import { endTurn } from "../src/approvals.ts";
import { deleteApplication } from "../src/delete.ts";
import { endHelperRun, startHelperRun } from "../src/helpers.ts";
import { endWorkingRuns } from "../src/resume.ts";
import { endRun, startRun } from "../src/runs.ts";
import { renameApplication } from "../src/threads.ts";
import {
  clearUsage,
  dropOldUsage,
  dropUsagePrice,
  keepUsage,
  keepUsageFor,
  type ModelCounts,
  setUsagePrice,
  startUsage,
  usageDays,
  usageFrom,
  usagePrices,
  type UsedTurn,
  workedOnFrom,
} from "../src/usage.ts";
import { fork, tailored } from "./family.ts";
import { approved, atTime, inStore, iso, KESTREL, MINUTE, NOW } from "./filling.ts";
import { inFolder, plain } from "./folder.ts";

const DAY = 24 * 60 * MINUTE;
const counts = (more: Partial<ModelCounts> = {}): ModelCounts => ({
  model: "sample",
  input: 10,
  cacheRead: 30,
  cacheWrite: 0,
  output: 20,
  reasoning: null,
  costUsd: null,
  credits: null,
  ownKey: false,
  ...more,
});
const turn = (more: Partial<UsedTurn> = {}): UsedTurn => ({
  turn: "one",
  at: iso(NOW),
  provider: "codex",
  account: null,
  ...more,
});
/** Keeps `used` of a turn that has just started. */
const started = (of: UsedTurn, used: readonly ModelCounts[]) =>
  Effect.andThen(startUsage(of, "sample"), keepUsage(of, used));
const rowsOf = (folder: string, from = NOW - 400 * DAY) => inStore(folder, usageFrom(iso(from)));

void test("a turn's later counts stand in for its earlier ones, by model", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const none = { input: null, cacheRead: null, cacheWrite: null, output: null };
    await inStore(folder, startUsage(turn({ application }), "sample"));
    // From its start on, also where its tool never says a number.
    const [begun] = await rowsOf(folder);
    assert.partialDeepStrictEqual(begun, { application, ...counts(none) });
    const later = [counts(), counts({ model: "small", ownKey: true, costUsd: 0.25 })];
    await inStore(folder, keepUsage(turn({ application }), later));
    await inStore(
      folder,
      started(turn({ turn: "two", at: iso(NOW + MINUTE), account: "work" }), [
        counts({ credits: 0.5 }),
      ]),
    );
    const base = { at: iso(NOW), provider: "codex", account: null };
    const first = { turn: "one", ...base, work: "application", application };
    const second = { turn: "two", ...base, at: iso(NOW + MINUTE), account: "work" };
    assert.deepEqual(plain(await rowsOf(folder)), [
      { ...first, ...later[0] },
      { ...first, ...later[1] },
      { ...second, work: "cv", application: null, ...counts({ credits: 0.5 }) },
    ]);
    assert.equal((await rowsOf(folder, NOW + 1)).length, 1);
  }));

void test("the counts of a deleted application stay, and name it no more", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await inStore(folder, started(turn({ application }), [counts()]));
    await inStore(folder, deleteApplication(folder, application, join(folder, "aside")));
    // A turn that ends after the delete names nothing that a later application could be.
    await inStore(folder, started(turn({ turn: "late", application }), [counts()]));
    const kept = (await rowsOf(folder)).map((row) => [row.work, row.application, row.output]);
    assert.deepEqual(kept, [
      ["application", null, 20],
      ["application", null, 20],
    ]);
    assert.deepEqual(await inStore(folder, workedOnFrom(iso(NOW - DAY))), []);
  }));

for (const gone of ["the first", "the copy"] as const)
  void test(`a copy counts what was used for it alone, also once ${gone} is deleted`, () =>
    inFolder(async (folder) => {
      const first = await tailored(folder);
      const run = await atTime(folder, NOW, startRun(first, "codex"));
      await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
      await inStore(folder, started(turn({ application: first }), [counts()]));
      const copy = await fork(folder, first);
      // The copy takes no counts and none of the agent's time along.
      assert.deepEqual(
        (await rowsOf(folder)).map((row) => row.application),
        [first],
      );
      const own = turn({ turn: "two", at: iso(NOW + MINUTE), application: copy });
      await inStore(folder, started(own, [counts({ output: 5 })]));
      const job = "Frontend Engineer, Maps";
      const worked = async () =>
        (await inStore(folder, workedOnFrom(iso(NOW)))).map((one) => [
          one.id,
          one.role,
          one.agentMs,
        ]);
      const both = [
        [first, job, MINUTE],
        [copy, `${job} (2)`, 0],
      ];
      assert.deepEqual(await worked(), both);
      const [deleted, left] = gone === "the first" ? [first, copy] : [copy, first];
      await inStore(folder, deleteApplication(folder, deleted, join(folder, "aside")));
      assert.deepEqual(
        await worked(),
        both.filter(([id]) => id === left),
      );
      // Both still count in the totals, each once.
      assert.deepEqual(
        (await rowsOf(folder)).map((row) => [row.application, row.output]),
        [
          [first === left ? first : null, 20],
          [copy === left ? copy : null, 5],
        ],
      );
    }));

void test("counts are kept 92 days, or as long as the person says, and all of them can go", () =>
  inFolder(async (folder) => {
    const ago = (days: number) =>
      started(turn({ turn: String(days), at: iso(NOW - days * DAY) }), [counts()]);
    for (const days of [100, 91, 20]) await inStore(folder, ago(days));
    const left = async () => (await rowsOf(folder)).map((row) => row.turn);
    assert.equal(await inStore(folder, usageDays), 92);
    // It says whether any went, as their words then have to leave the file written ahead too.
    assert.equal(await atTime(folder, NOW, dropOldUsage), true);
    assert.equal(await atTime(folder, NOW, dropOldUsage), false);
    assert.deepEqual(await left(), ["91", "20"]);
    assert.equal(await atTime(folder, NOW, keepUsageFor(30)), true);
    assert.deepEqual(await left(), ["20"]);
    await atTime(folder, NOW, keepUsageFor(null));
    await atTime(folder, NOW + 900 * DAY, dropOldUsage);
    assert.deepEqual([await inStore(folder, usageDays), await left()], [null, ["20"]]);
    await inStore(folder, clearUsage);
    assert.deepEqual(await left(), []);
  }));

void test("counts the person deleted stay deleted, whatever a turn at work tells after", () =>
  inFolder(async (folder) => {
    const working = turn({ turn: "working" });
    await inStore(folder, started(working, [counts()]));
    await inStore(folder, clearUsage);
    await inStore(folder, keepUsage(working, [counts({ output: 90 })]));
    assert.deepEqual(await rowsOf(folder), []);
    // The next turn counts again.
    await inStore(folder, started(turn({ turn: "next" }), [counts()]));
    assert.deepEqual(
      (await rowsOf(folder)).map((row) => row.turn),
      ["next"],
    );
  }));

const said = { kind: "agent", text: "Reading it.", at: iso(NOW + MINUTE) };
const asks = { kind: "approval", number: 1, asks: "command", at: iso(NOW + MINUTE) };
// The next start of the app ends a turn a crash cut off, and a quit ends its turns as it closes.
const crash = { at: NOW + 2 * DAY, end: () => endWorkingRuns };
const quit = {
  at: NOW + 3 * MINUTE,
  end: (id: number) =>
    endTurn(id, "failed", { kind: "ended", reason: "stopped", cutOff: "agent" as const }),
};

for (const [closed, saved, by, minutes] of [
  ["crashed on with something saved", [said], crash, 1],
  ["crashed on with nothing saved", [], crash, 0],
  ["crashed on with a request waiting", [said, asks], crash, 1],
  ["quit on", [said], quit, 1],
  ["quit on with a request waiting", [said, asks], quit, 1],
] as const)
  void test(`a turn the app ${closed} lasts until the last thing saved of it`, () =>
    inFolder(async (folder) => {
      const application = await approved(folder);
      const id = await atTime(folder, NOW, startRun(application, "codex"));
      const keep = Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`
          UPDATE agent_runs SET events_json = ${JSON.stringify(saved)} WHERE id = ${id}
        `,
      );
      await inStore(folder, keep);
      await atTime(folder, by.at, by.end(id));
      await inStore(folder, started(turn({ application }), [counts()]));
      const [worked] = await inStore(folder, workedOnFrom(iso(NOW - 1)));
      assert.equal(worked?.agentMs, minutes * MINUTE);
    }));

void test("Usage counts a run once across models and stops at the first interruption", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(KESTREL));
    const other = await inStore(folder, addApplication(KESTREL));
    const first = await atTime(folder, NOW, startRun(application, "codex"));
    const stop = { kind: "ended", reason: "stopped", cutOff: "agent", at: iso(NOW + DAY) };
    const late = { ...said, at: iso(NOW + 3 * MINUTE) };
    await inStore(
      folder,
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`
          UPDATE agent_runs SET events_json = ${JSON.stringify([said, stop, late, stop])},
            state = 'failed', ended_at = ${stop.at} WHERE id = ${first}
        `,
      ),
    );
    const next = await atTime(folder, NOW + DAY, startRun(application, "codex"));
    await atTime(folder, NOW + DAY + 2 * MINUTE, endRun(next, "ended"));
    await inStore(folder, started(turn({ application }), [counts(), counts({ model: "small" })]));
    await inStore(folder, started(turn({ application: other, turn: "two" }), [counts()]));
    const rows = await inStore(folder, workedOnFrom(iso(NOW)));
    assert.deepEqual(
      rows.map(({ id, agentMs }) => [id, agentMs]),
      [
        [application, 3 * MINUTE],
        [other, 0],
      ],
    );
  }));

void test("a turn that ends before it began, as after the clock was set back, takes no time off", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(KESTREL));
    for (const [begins, ends] of [
      [NOW, NOW + 3 * MINUTE],
      [NOW + DAY, NOW + DAY - 60 * MINUTE],
    ] as const) {
      const run = await atTime(folder, begins, startRun(application, "codex"));
      await atTime(folder, ends, endRun(run, "ended"));
    }
    await inStore(folder, started(turn({ application }), [counts()]));
    const [worked] = await inStore(folder, workedOnFrom(iso(NOW)));
    assert.equal(worked?.agentMs, 3 * MINUTE);
  }));

void test("Usage never rescans every run per job or searches for the cutoff per event", () =>
  inFolder(async (folder) => {
    const reads: Statement.Statement<unknown>[] = [];
    const collect: Statement.Transformer = (query) => {
      reads.push(query);
      return Effect.succeed(query);
    };
    const read = Effect.provideService(
      workedOnFrom(iso(NOW)),
      Statement.CurrentTransformer,
      collect,
    );
    await inStore(folder, read);
    assert.equal(reads.length, 1);
    const [query] = reads;
    assert.ok(query);
    const plan = await inStore(
      folder,
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql<{ id: number; parent: number; detail: string }>`EXPLAIN QUERY PLAN ${query}`,
      ),
    );
    const correlated = new Set(
      plan.filter((p) => p.detail.includes("CORRELATED")).map((p) => p.id),
    );
    const scans = plan.filter(
      (p) => correlated.has(p.parent) && p.detail.startsWith("SCAN agent_runs"),
    );
    assert.deepEqual(scans, []);
    assert.ok(plan.filter((p) => p.detail.includes("json_each")).length <= 2);
  }));

void test("an application says how long its agent worked, without the helpers beside it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW + DAY, startRun(application, "codex"));
    const { id } = await atTime(folder, NOW + DAY, startHelperRun(run, { harness: "codex" }));
    await atTime(folder, NOW + DAY + 60_000, endHelperRun(id, "completed"));
    await atTime(folder, NOW + DAY + 90_000, endRun(run, "ended"));
    await atTime(folder, NOW + DAY + 2 * MINUTE, startRun(application, "codex"));
    const at = iso(NOW + DAY);
    await inStore(folder, started(turn({ application, at }), [counts()]));
    const worked = await inStore(folder, workedOnFrom(iso(NOW + DAY - 1)));
    const job = { company: "Kestrel Maps", role: "Frontend Engineer, Maps" };
    const row = { id: application, ...job, agentMs: 90_000 };
    assert.partialDeepStrictEqual(plain(worked), [row]);
    // The person's own name for it takes the role's place, as in the sidebar.
    await inStore(folder, renameApplication(application, "The map job"));
    const [renamed] = await inStore(folder, workedOnFrom(iso(NOW + DAY - 1)));
    assert.deepEqual([renamed?.role, renamed?.company], ["The map job", "Kestrel Maps"]);
  }));

void test("a price of the person's stands until they change or drop it", () =>
  inFolder(async (folder) => {
    const price = { provider: "pi", account: null, model: "openai/sample", input: 1, output: 8.5 };
    const caches = { cacheRead: 0.1, cacheWrite: 0 };
    await inStore(folder, setUsagePrice({ ...price, ...caches }));
    await inStore(folder, setUsagePrice({ ...price, ...caches, input: 2 }));
    assert.deepEqual(plain(await inStore(folder, usagePrices)), [
      { ...price, ...caches, input: 2 },
    ]);
    await inStore(folder, dropUsagePrice(price));
    assert.deepEqual(await inStore(folder, usagePrices), []);
  }));

void test("a price is one account's, and another account of the provider has its own", () =>
  inFolder(async (folder) => {
    const rates = { input: 1, cacheRead: 1, cacheWrite: 1, output: 8 };
    const own = { provider: "claude", account: null, model: "sample", ...rates };
    const work = { ...own, account: "claude-work", input: 3 };
    const home = { ...own, account: "claude-home", input: 5 };
    for (const price of [work, own, home]) await inStore(folder, setUsagePrice(price));
    await inStore(folder, setUsagePrice({ ...own, output: 9 }));
    const all = async () => plain(await inStore(folder, usagePrices));
    assert.deepEqual(await all(), [{ ...own, output: 9 }, home, work]);
    await inStore(folder, dropUsagePrice(own));
    assert.deepEqual(await all(), [home, work]);
    await inStore(folder, dropUsagePrice(work));
    assert.deepEqual(await all(), [home]);
  }));
