// What each turn of the person's AI used, kept as the tools told it. Made-up data only.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { type UsageRow, usageFrom } from "@applycalm/core/usage";
import type { Harness, SearchTurn } from "@applycalm/harness-bridge/harness";
import type { ModelUse } from "@applycalm/harness-bridge/token-usage";
import { Effect, ManagedRuntime } from "effect";
import { storageLayer } from "@applycalm/core/storage";
import type { PickedCodex } from "../../src/main/import-harness.ts";
import { type Counted, counting } from "../../src/main/used-turns.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";

const NOON = Date.UTC(2026, 11, 3, 12);
const DATA = "/made-up/data";
const work = { id: "work", name: "Work", home: "/made-up/work" };
const SETTINGS: Settings = { language: "en", appearance: "light", codexAccounts: [work] };
const TOKENS = { input: 100, cacheRead: 40, cacheWrite: 0, output: 20 };
const JOB = {
  company: "Bright Harbour",
  roleTitle: "Map maker",
  location: null,
  sourceUrl: null,
  status: "in_progress",
} as const;
const SEARCH: SearchTurn = {
  cwd: "/made-up",
  prompt: "",
  compactPrompt: "",
  task: "Find this job.",
  found: async () => undefined,
};

interface Script {
  readonly told?: readonly (readonly ModelUse[])[];
  readonly ends?: Effect.Effect<string, Error>;
  readonly starts?: boolean;
}

/** A harness whose turn starts, then tells `told` one after another, and ends as `ends` says. */
function telling({ told = [], ends = Effect.succeed("completed"), starts = true }: Script) {
  const run = ({ started, usage }: Pick<SearchTurn, "started" | "usage">) =>
    Effect.suspend(() => {
      if (starts) started?.();
      for (const used of told) usage?.(used);
      return ends;
    });
  return (): Harness<unknown> => ({ runTurn: run, runSearch: run });
}

/** Runs `run` with a workspace of its own, which goes with its folder at the end. */
async function inWorkspace(run: (workspace: Workspace) => Promise<void>): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "applycalm-used-"));
  const runtime = ManagedRuntime.make(storageLayer(folder));
  try {
    await run((effect) => runtime.runPromise(effect));
  } finally {
    await runtime.dispose();
    await rm(folder, { recursive: true });
  }
}

const never = (error: unknown): void => assert.fail(String(error));
const setupOf = (harness: Counted["harness"]) => ({
  harness,
  providers: { data: DATA },
  settings: () => SETTINGS,
});
const search = (harness: Harness<unknown>) => Effect.runPromiseExit(harness.runSearch(SEARCH));
const kept = (workspace: Workspace): Promise<readonly UsageRow[]> =>
  workspace(usageFrom(new Date(0).toISOString()));

void test("a turn keeps the last it told of each model, with who ran it and for what", () =>
  inWorkspace(async (workspace) => {
    const id = await workspace(addApplication(JOB));
    let told = 0;
    const counts = { workspace, failed: never, told: () => (told += 1), now: () => NOON };
    const last = [
      { model: "made-up-large", tokens: { ...TOKENS, reasoning: 5 }, costUsd: 0.5 },
      { tokens: TOKENS, ownKey: true as const },
    ];
    const { harness } = counting(setupOf(telling({ told: [[{ tokens: TOKENS }], last] })), counts);
    await search(
      harness(undefined, false, { home: work.home, model: "made-up-small" }, { application: id }),
    );
    const rows = await kept(workspace);
    const of = { turn: rows[0]?.turn, at: new Date(NOON).toISOString(), application: id };
    const by = { provider: "codex", account: "work", work: "application", credits: null };
    assert.deepEqual(rows, [
      {
        ...of,
        ...by,
        model: "made-up-large",
        ...TOKENS,
        reasoning: 5,
        costUsd: 0.5,
        ownKey: false,
      },
      {
        ...of,
        ...by,
        model: "made-up-small",
        ...TOKENS,
        reasoning: null,
        costUsd: null,
        ownKey: true,
      },
    ]);
    assert.ok(told > 0);
  }));

void test("a turn whose tool tells nothing is kept without a number", () =>
  inWorkspace(async (workspace) => {
    const counts = { workspace, failed: never, told: () => undefined };
    const { harness } = counting(setupOf(telling({})), counts);
    const picks: readonly (PickedCodex | undefined)[] = [
      undefined,
      { cliModel: "claude/opus" },
      { piModel: "mistral/made-up" },
    ];
    for (const picked of picks) await search(harness(undefined, false, picked));
    const rows = await kept(workspace);
    const shown = rows.map(({ provider, account, model, work: of, input, costUsd }) => [
      provider,
      account,
      model,
      of,
      input,
      costUsd,
    ]);
    assert.deepEqual(
      new Set(shown.map((row) => row.join())),
      new Set(["codex,,,cv,,", "claude,,opus,cv,,", "pi,,mistral/made-up,cv,,"]),
    );
  }));

void test("a turn that never started keeps nothing, and one that failed keeps what it told", () =>
  inWorkspace(async (workspace) => {
    const counts = { workspace, failed: never, told: () => undefined };
    const fails = Effect.fail(new Error("made up"));
    const unstarted = counting(setupOf(telling({ ends: fails, starts: false })), counts);
    assert.equal((await search(unstarted.harness(undefined))).toString().includes("made up"), true);
    assert.deepEqual(await kept(workspace), []);
    const failed = counting(
      setupOf(telling({ told: [[{ tokens: TOKENS }]], ends: fails })),
      counts,
    );
    await search(failed.harness(undefined));
    assert.deepEqual(
      (await kept(workspace)).map(({ input }) => input),
      [100],
    );
  }));

void test("counts that cannot be kept are told of, and the turn ends as it would", async () => {
  const errors: unknown[] = [];
  const refused = new Error("The disk is full");
  const workspace: Workspace = () => Promise.reject(refused);
  const counts = {
    workspace,
    failed: (error: unknown) => void errors.push(error),
    told: () => undefined,
  };
  const { harness } = counting(setupOf(telling({ told: [[{ tokens: TOKENS }]] })), counts);
  assert.equal(await Effect.runPromise(harness(undefined).runSearch(SEARCH)), "completed");
  assert.ok(errors.length > 0 && errors.every((error) => error === refused));
});
