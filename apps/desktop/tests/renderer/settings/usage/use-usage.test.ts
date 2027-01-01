// When the Usage page reads its counts and its limits again. Made-up data only.
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { mock, test } from "node:test";
import {
  type UsageState,
  type WatchedActions,
  usageWatch,
  watchUsage,
} from "../../../../src/renderer/settings/usage/use-usage.ts";
import type { AccountLimits } from "../../../../src/shared/limits.ts";
import type { UsageRow } from "../../../../src/shared/usage.ts";

const limitAt = (usedPercent: number): AccountLimits => ({
  provider: "codex",
  account: null,
  windows: [{ minutes: 300, usedPercent, heardAt: "2026-12-10T12:00:00.000Z" }],
});

/** The page's calls, whose limits and reads a test changes and counts. */
function calls() {
  const read = { usage: 0, limits: 0 };
  const now: { limits: readonly AccountLimits[]; rows: readonly UsageRow[] } = {
    limits: [limitAt(40)],
    rows: [],
  };
  const heard: Record<"usage" | "limits", () => void> = {
    usage: () => assert.fail("Nobody listens."),
    limits: () => assert.fail("Nobody listens."),
  };
  const listen = (to: keyof typeof heard) => (listener: () => void) => {
    heard[to] = listener;
    return () => {
      heard[to] = () => undefined;
    };
  };
  const actions: WatchedActions = {
    getUsage: async (from) => {
      read.usage += 1;
      const rows = now.rows.filter(({ at }) => Date.parse(at) >= from);
      return { rows, applications: [], prices: [], keptDays: 92 };
    },
    getLimits: async () => {
      read.limits += 1;
      return now.limits;
    },
    onUsageChanged: listen("usage"),
    onLimitsChanged: listen("limits"),
  };
  return { actions, now, read, heard };
}

/** The limit the page shows. */
const shown = (state: UsageState | undefined) =>
  typeof state === "object" ? state.limits[0]?.windows[0]?.usedPercent : state;

void test("a limit an agent told of and a new sign-in both show at once", async () => {
  const { actions, now, read, heard } = calls();
  const states: UsageState[] = [];
  const stop = watchUsage(actions, 7, (state) => states.push(state));
  await setImmediate();
  assert.equal(shown(states.at(-1)), 40);
  now.limits = [limitAt(55)];
  // A sign-in took the account's place, which changes no count.
  heard.limits();
  await setImmediate();
  assert.equal(shown(states.at(-1)), 55);
  assert.deepEqual(read, { usage: 1, limits: 2 });
  now.limits = [limitAt(60)];
  heard.usage();
  await setImmediate();
  assert.equal(shown(states.at(-1)), 60);
  assert.deepEqual(read, { usage: 2, limits: 3 });
  // The page leaves with a read on its way, and then hears of no change.
  now.limits = [limitAt(70)];
  heard.limits();
  stop();
  heard.limits();
  heard.usage();
  await setImmediate();
  assert.equal(shown(states.at(-1)), 60);
  assert.deepEqual(read, { usage: 2, limits: 4 });
});

/** A run at `at` that a tool counted. */
const ran = (at: number): UsageRow => ({
  turn: String(at),
  at: new Date(at).toISOString(),
  provider: "codex",
  account: null,
  model: "",
  application: null,
  work: "cv",
  input: 10,
  cacheRead: null,
  cacheWrite: null,
  output: 5,
  reasoning: null,
  costUsd: null,
  credits: null,
  ownKey: false,
});

const pass = async (count: number) => {
  for (let passed = 0; passed < count; passed += 1) {
    mock.timers.tick(60_000);
    await setImmediate();
  }
};

void test("a run leaves the last 24 hours to the minute, with no read for nothing until then", async () => {
  const noon = Date.UTC(2026, 11, 10, 12);
  const minutes = (count: number) => noon + count * 60_000;
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: minutes(1) });
  try {
    const { actions, now, read } = calls();
    // One ran 23 hours and 40 minutes ago, and one just now.
    now.rows = [ran(minutes(21) - 24 * 3_600_000), ran(noon)];
    const states: UsageState[] = [];
    const stop = watchUsage(actions, 1, (state) => states.push(state));
    await setImmediate();
    const rows = () => {
      const state = states.at(-1);
      return typeof state === "object" ? state.rows.length : state;
    };
    await pass(19);
    assert.deepEqual([rows(), read.usage], [2, 1]);
    await pass(2);
    assert.deepEqual([rows(), read.usage], [1, 2]);
    // The hour of the last column ends, and nothing else leaves in it.
    await pass(38);
    assert.deepEqual([rows(), read.usage], [1, 3]);
    stop();
  } finally {
    mock.timers.reset();
  }
});

void test("counts asked for before midnight and read after it are read again at once", async () => {
  const midnight = new Date(2026, 11, 11).getTime();
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: midnight - 1000 });
  try {
    const { actions, read } = calls();
    const slow = Promise.withResolvers<undefined>();
    const states: UsageState[] = [];
    const getUsage: WatchedActions["getUsage"] = async (from) => {
      const usage = await actions.getUsage(from);
      if (read.usage === 1) await slow.promise;
      return usage;
    };
    const stop = watchUsage({ ...actions, getUsage }, 7, (state) => states.push(state));
    mock.timers.setTime(midnight + 1000);
    slow.resolve(undefined);
    await setImmediate();
    mock.timers.tick(0);
    await setImmediate();
    const last = states.at(-1);
    assert.equal(typeof last === "object" && last.now.getTime() > midnight, true);
    assert.equal(read.usage, 2);
    stop();
  } finally {
    mock.timers.reset();
  }
});

void test("a try again whose watch another one replaces ends with the read of that one", async () => {
  const { actions } = calls();
  const heard: string[] = [];
  const usage = Promise.withResolvers<Awaited<ReturnType<typeof actions.getUsage>>>();
  const waits = { ...actions, getUsage: () => usage.promise };
  const { watch, stop } = usageWatch(waits, () => heard.push("shown"));
  watch(7, () => heard.push("again"));
  stop();
  watch(30);
  await setImmediate();
  assert.equal(heard.join(), "", "the new period is not read yet");
  usage.resolve(await actions.getUsage(0));
  await setImmediate();
  assert.equal(heard.join(), "shown,again");
  stop();
});
