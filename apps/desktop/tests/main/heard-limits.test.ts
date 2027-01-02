// What Settings knows of the usage limits, which the tools tell of as they work. Made-up data only.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { AgentUsed } from "@applycalm/core/run-events";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import type { Harness } from "@applycalm/harness-bridge/harness";
import type { LimitWindow } from "@applycalm/harness-bridge/usage-limits";
import { Effect } from "effect";
import { heardLimits, hearing } from "../../src/main/heard-limits.ts";
import { fakeTurns, importHarness, type PickedCodex } from "../../src/main/import-harness.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { AFTER_RESET_MS } from "../../src/main/limit-watch.ts";
import { shownLimits, signInChanged } from "../../src/main/limit-sign-ins.ts";
import { type UsageState, watchUsage } from "../../src/renderer/settings/usage/use-usage.ts";
import { sameLimit } from "../../src/shared/limits.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";
import { toolsOf } from "./tools-of.ts";

const NOON = Date.UTC(2026, 11, 3, 12);
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOON + hours * HOUR).toISOString();
const DATA = "/made-up/data";
const work = { id: "work", name: "Work", home: "/made-up/work" };
const SETTINGS: Settings = { language: "en", appearance: "light", codexAccounts: [work] };
const FIVE_HOURS: LimitWindow = { minutes: 300, usedPercent: 82, resetsAt: at(2) };
const WEEK: LimitWindow = { minutes: 10_080, usedPercent: 40, resetsAt: at(90) };

/** A harness that tells of `windows` as each of its turns starts. */
const telling = (windows: readonly LimitWindow[]): Harness<unknown> => {
  const run = ({ limits }: { limits?: (told: readonly LimitWindow[]) => void }) =>
    Effect.sync(() => {
      limits?.(windows);
      return "completed";
    });
  return { runTurn: run, runSearch: run };
};
const tellsWeek: JobRunOptions["harness"] = () => telling([WEEK]);
// One with no reset stands however late it is.
const tellsFull: JobRunOptions["harness"] = () => telling([{ minutes: 300, usedPercent: 100 }]);
const used = (account: string | null, by: Pick<AgentUsed, "cli" | "pi" | "openCode"> = {}) => ({
  account,
  accountName: null,
  model: null,
  effort: null,
  serviceTier: null,
  ...by,
});
const SEARCH = {
  cwd: "/made-up",
  prompt: "",
  compactPrompt: "",
  task: "Find this job.",
  found: async () => undefined,
};

void test("each account's limits are kept apart, one told of at a time beside the others", async () => {
  let tells: readonly LimitWindow[] = [];
  const providers = { data: DATA };
  const made: JobRunOptions["harness"] = () => telling(tells);
  const setup = { harness: made, providers, settings: () => SETTINGS };
  let now = NOON;
  const { harness, heard } = hearing(setup, () => now);
  const turn = (picked: PickedCodex | undefined, windows: readonly LimitWindow[]) => {
    tells = windows;
    return Effect.runPromise(harness(undefined, false, picked).runSearch(SEARCH));
  };
  await turn(undefined, [WEEK]);
  await turn({ home: work.home }, [FIVE_HOURS]);
  await turn({ cliModel: "claude/opus" }, [WEEK]);
  await turn({ cliModel: "claude/opus" }, [FIVE_HOURS]);
  now += HOUR;
  await turn({ cliModel: "claude/opus" }, [{ ...FIVE_HOURS, usedPercent: 91 }]);
  // Each keeps the time it was told, as the week's figure is no newer for the hours'.
  const week = { ...WEEK, heardAt: at(0) };
  const claude = [{ ...FIVE_HOURS, usedPercent: 91, heardAt: at(1) }, week];
  assert.deepEqual(heard(), [
    { provider: "codex", account: null, windows: [week] },
    { provider: "codex", account: "work", windows: [{ ...FIVE_HOURS, heardAt: at(0) }] },
    { provider: "claude", account: null, windows: claude },
  ]);
});

void test("the Usage page shows a limit as soon as a tool told of it, though no count came with it", async () => {
  const providers = { data: DATA };
  const app = hearing({ harness: tellsWeek, providers, settings: () => SETTINGS }, () => NOON);
  const states: UsageState[] = [];
  const stop = watchUsage(
    {
      getUsage: async () => ({ rows: [], applications: [], prices: [], keptDays: 92 }),
      // As usage-ipc.ts tells the page.
      onUsageChanged: (listener) => {
        app.onHeard(listener);
        return () => undefined;
      },
      getLimits: async () => app.heard(),
      onLimitsChanged: () => () => undefined,
    },
    7,
    (state) => states.push(state),
  );
  const limits = () => {
    const state = states.at(-1);
    return typeof state === "object" ? state.limits : state;
  };
  await setImmediate();
  assert.deepEqual(limits(), []);
  await Effect.runPromise(app.harness(undefined, false, undefined).runSearch(SEARCH));
  await setImmediate();
  stop();
  const week = { ...WEEK, heardAt: at(0) };
  assert.deepEqual(limits(), [{ provider: "codex", account: null, windows: [week] }]);
});

void test("a limit is forgotten once it reset, and one of a removed account is not shown", () => {
  let now = NOON;
  const heard = heardLimits(() => now);
  heard.hears({ provider: "claude", home: undefined }, [FIVE_HOURS, WEEK]);
  heard.hears({ provider: "codex", home: "/made-up/gone" }, [WEEK]);
  const minutes = () => heard.listed(DATA, SETTINGS)[0]?.windows.map((one) => one.minutes);
  // The vendor's clock can be a little behind this one.
  now += 2 * HOUR + AFTER_RESET_MS - 1;
  assert.deepEqual(minutes(), [300, 10_080]);
  now += HOUR;
  assert.deepEqual(heard.listed(DATA, SETTINGS), [
    { provider: "claude", account: null, windows: [{ ...WEEK, heardAt: at(0) }] },
  ]);
  now += 100 * HOUR;
  assert.deepEqual(heard.listed(DATA, SETTINGS), []);
});

void test("a new sign-in forgets the limits of the account it took the place of alone", async () => {
  const data = tempFolder("sign-in");
  const providers = {
    data,
    searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
    tools: toolsOf({ CODEX_HOME: join(data, "main") }),
  } as const;
  const setup = { harness: tellsWeek, providers, settings: () => SETTINGS };
  const app = hearing(setup, () => NOON);
  const turn = (picked: PickedCodex) =>
    Effect.runPromise(app.harness(undefined, false, picked).runSearch(SEARCH));
  await turn({ home: undefined });
  await turn({ home: work.home });
  await turn({ cliModel: "claude/opus" });
  const left = () => app.heard().map(({ provider, account }) => account ?? provider);
  const ended: ((used: AgentUsed) => boolean)[] = [];
  const watch = { signInChanged: async (of: (used: AgentUsed) => boolean) => void ended.push(of) };
  // The turns by a yes whose agent is still being started hear of the same accounts.
  const told: typeof ended = [];
  const runs = { accountChanged: (of: (used: AgentUsed) => boolean) => void told.push(of) };
  let saved = SETTINGS;
  const editSettings = async (apply: (current: Settings) => Settings | Promise<Settings>) =>
    (saved = await apply(saved));
  const changed = signInChanged({ ...app, runs, editSettings }, watch);
  await changed("claude");
  assert.deepEqual(left(), ["codex", "work"]);
  await changed("codex", "work");
  assert.deepEqual(left(), ["codex"]);
  // Codex can keep its sign-in in the system's keyring, where no file tells of it.
  assert.deepEqual(Object.keys(saved.signedIn ?? {}), ["claude", "work"]);
  assert.deepEqual(saved.signedOut, []);
  const agents = [
    used(null),
    used("work"),
    used(null, { cli: "claude" }),
    used(null, { pi: true }),
    used(null, { openCode: true }),
  ];
  assert.deepEqual(told, ended);
  assert.deepEqual(
    ended.map((of) => agents.map(of)),
    [
      [false, false, true, false, false],
      [false, true, false, false, false],
    ],
  );
  // The line waits on while nobody is signed in (line-rests.ts).
  await changed("codex", "work", "signedOut");
  await changed("claude", null, "signedOut");
  assert.deepEqual(saved.signedOut, ["work", "claude"]);
  await changed("codex", "work");
  assert.deepEqual(saved.signedOut, ["claude"]);
});

void test("a sign-in ends each yes at once, and the limits and Settings follow once it is confirmed", async () => {
  const data = tempFolder("sign-in-steps");
  const providers = {
    data,
    searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
    tools: toolsOf({ CODEX_HOME: join(data, "main") }),
  } as const;
  let saved: Settings = { ...SETTINGS, signedIn: { codex: at(-2) }, signedOut: ["codex"] };
  const settings = () => saved;
  const app = hearing({ harness: tellsFull, providers, settings }, () => NOON);
  const turn = app.harness(undefined, false, { home: undefined }).runSearch(SEARCH);
  await Effect.runPromise(turn);
  const ended = { yeses: 0 };
  const counts = () => void (ended.yeses += 1);
  const changed = signInChanged(
    {
      ...app,
      runs: { accountChanged: counts },
      editSettings: async (apply) => (saved = await apply(saved)),
    },
    { signInChanged: async () => undefined },
  );
  const stands = () => [ended.yeses, app.heard().length, saved.signedOut, saved.signedIn];
  const before = saved.signedIn;
  // A run that worked since the sign-out takes that away alone. The time stays, for its own limits.
  await changed("codex", null, "answered");
  assert.deepEqual(stands(), [0, 1, [], before]);
  await changed("codex", null, "unchecked");
  assert.deepEqual(stands(), [1, 1, [], before]);
  await changed("codex", null, "confirmed");
  assert.deepEqual(stands().slice(0, 3), [1, 0, []]);
  assert.notDeepEqual(saved.signedIn, before);
});

void test("after a sign-out the line knows the limits still, and Settings shows them no more", async () => {
  const data = tempFolder("sign-out");
  const providers = {
    data,
    searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
    tools: toolsOf({ CODEX_HOME: join(data, "main") }),
  } as const;
  const setup = { harness: tellsFull, providers, settings: () => SETTINGS };
  let now = NOON;
  const app = hearing(setup, () => now);
  const turn = () =>
    Effect.runPromise(app.harness(undefined, false, { home: undefined }).runSearch(SEARCH));
  await turn();
  let saved = SETTINGS;
  const changed = signInChanged(
    {
      ...app,
      runs: { accountChanged: () => undefined },
      editSettings: async (apply) => (saved = await apply(saved)),
    },
    { signInChanged: async () => undefined },
  );
  await changed("codex", null, "signedOut");
  const windows = () => app.heard().flatMap((one) => one.windows.length);
  assert.deepEqual([windows(), shownLimits(app.heard(), saved)], [[1], []]);
  // Someone signed in to Codex outside the app, and its next run tells of their account.
  now = Date.now() + HOUR;
  await turn();
  assert.equal(shownLimits(app.heard(), saved).length, 1);
  await changed("codex");
  assert.deepEqual(windows(), []);
});

void test("two agents share a limit when they use one account, whatever its model", () => {
  const codex = { account: null, model: "gpt-6" };
  assert.equal(sameLimit(codex, { account: null, model: null }), true);
  assert.equal(sameLimit(codex, { account: "work", model: "gpt-6" }), false);
  const claude = { account: null, model: "claude/opus", cli: "claude" } as const;
  assert.equal(sameLimit(claude, { ...claude, model: "claude/sonnet" }), true);
  assert.equal(sameLimit(claude, codex), false);
  const pi = { account: null, model: "openai/gpt-6", pi: true } as const;
  assert.equal(sameLimit(pi, { ...pi, model: "openai/gpt-6-mini" }), true);
  assert.equal(sameLimit(pi, { ...pi, model: "mistral/large" }), false);
});

void test("a scripted turn can tell of the usage limits, or end at one", async () => {
  const limitAt = { said: "You've hit your usage limit.", resetsAt: at(2) };
  const file = join(tempFolder("limits"), "fake.json");
  writeFileSync(file, JSON.stringify({ turns: [{ calls: [], limits: [WEEK], limitAt }] }));
  const turns = await fakeTurns({ APPLYCALM_FAKE_HARNESS: file }, true);
  const heard: unknown[] = [];
  const limits = (windows: unknown) => void heard.push(windows);
  const search = importHarness(turns, {})(undefined).runSearch({ ...SEARCH, limits });
  const failure = await Effect.runPromise(Effect.flip(search));
  assert.deepEqual(heard, [[WEEK]]);
  assert.ok(failure instanceof CodexTurnFailed);
  assert.deepEqual(failure.limit, limitAt);
});
