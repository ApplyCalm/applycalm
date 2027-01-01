// What each turn of the person's AI used, kept as the tools told it. Made-up data only.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { clearUsage, type UsageRow, usageFrom } from "@applycalm/core/usage";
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
  /** Waited for after the first of `told`. */
  readonly between?: () => Promise<void>;
  /** How often it says that it started, as Claude Code can say so again in one turn. */
  readonly starts?: number;
}

/** A harness whose turn starts, then tells `told` one after another, and ends as `ends` says. */
function telling(script: Script) {
  const { told = [], ends = Effect.succeed("completed"), starts = 1, between } = script;
  const run = ({ started, usage }: Pick<SearchTurn, "started" | "usage">) =>
    Effect.gen(function* () {
      if (starts > 0) started?.();
      for (const [at, used] of told.entries()) {
        usage?.(used);
        if (at === 0 && between !== undefined) yield* Effect.promise(between);
        if (at + 1 < starts) started?.();
      }
      return yield* ends;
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
      harness(undefined, false, { account: "work", model: "made-up-small" }, { application: id }),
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

void test("counts deleted while a turn works stay deleted, though it goes on telling", () =>
  inWorkspace(async (workspace) => {
    const heard = Promise.withResolvers<void>();
    const told = async () => {
      if ((await kept(workspace))[0]?.input === TOKENS.input) heard.resolve();
    };
    const between = async () => {
      await heard.promise;
      await workspace(clearUsage);
    };
    const counts = { workspace, failed: never, told: () => void told() };
    const later = [[{ tokens: TOKENS }], [{ tokens: { ...TOKENS, output: 90 } }]];
    const { harness } = counting(setupOf(telling({ told: later, between, starts: 2 })), counts);
    await search(harness(undefined));
    assert.deepEqual(await kept(workspace), []);
  }));

void test("each of two accounts that share a home keeps its own counts", () =>
  inWorkspace(async (workspace) => {
    const twins = [work, { ...work, id: "second", name: "Second" }];
    const setup = {
      ...setupOf(telling({})),
      settings: () => ({ ...SETTINGS, codexAccounts: twins }),
    };
    const { harness } = counting(setup, { workspace, failed: never, told: () => undefined });
    for (const account of ["work", "second"])
      await search(harness(undefined, false, { home: work.home, account }));
    await search(harness(undefined, false, { home: undefined }));
    const accounts = (await kept(workspace)).map(({ account }) => account);
    assert.deepEqual([accounts.length, new Set(accounts)], [3, new Set(["work", "second", null])]);
  }));

void test("each setup of a provider keeps its own counts, apart from the provider's own", () =>
  inWorkspace(async (workspace) => {
    const counts = { workspace, failed: never, told: () => undefined };
    const { harness } = counting(setupOf(telling({ told: [[{ tokens: TOKENS }]] })), counts);
    const picks: readonly PickedCodex[] = [
      { cliModel: "claude/opus", account: "claude-one" },
      { cliModel: "claude/opus", account: "claude-two" },
      { cliModel: "claude/opus" },
      { piModel: "mistral/made-up", account: "pi-one" },
    ];
    for (const picked of picks) await search(harness(undefined, false, picked));
    const shown = (await kept(workspace)).map(({ provider, account }) => `${provider} ${account}`);
    assert.deepEqual(shown.toSorted(), [
      "claude claude-one",
      "claude claude-two",
      "claude null",
      "pi pi-one",
    ]);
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
    const rows = (await kept(workspace)).toSorted((one, other) =>
      one.provider < other.provider ? -1 : 1,
    );
    assert.deepEqual(
      rows.map(({ provider, account, model, work: of, input, costUsd }) => [
        provider,
        account,
        model,
        of,
        input,
        costUsd,
      ]),
      [
        ["claude", null, "opus", "cv", null, null],
        ["codex", null, "", "cv", null, null],
        ["pi", null, "mistral/made-up", "cv", null, null],
      ],
    );
  }));

void test("a turn that never started keeps nothing, and one that failed keeps what it told", () =>
  inWorkspace(async (workspace) => {
    const counts = { workspace, failed: never, told: () => undefined };
    const fails = Effect.fail(new Error("made up"));
    const unstarted = counting(setupOf(telling({ ends: fails, starts: 0 })), counts);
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
