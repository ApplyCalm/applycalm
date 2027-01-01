// Which AI a kept CV import goes to (ARCHITECTURE §7, step 1): the one Settings name as the person
// presses Read my CVs, which its failure names too, and no other that they pick meanwhile.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { defaultAgent } from "../../src/shared/fallback.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { BYTES, FILE, LIMIT, SETTINGS, asks, finds, importOn } from "./kept-import.ts";

const idOf = (provider: string, at: number) =>
  `${provider}-${String(at).repeat(8)}-3333-4333-8333-333333333333`;
const two = (provider: string) => [
  { id: idOf(provider, 1), name: "Work" },
  { id: idOf(provider, 2), name: "Side" },
];
/** Two added accounts of each provider. Codex runs with its second while no other AI is chosen. */
const ACCOUNTS: Settings = {
  ...SETTINGS,
  codexAccounts: two("codex"),
  codexAccount: idOf("codex", 2),
  setups: [...two("claude"), ...two("pi"), ...two("opencode")],
};

const refuses = () => fakeHarness([], { ended: "failed" });

void test("a failure names the account that ran, of the provider that ran", LIMIT, async () => {
  const claude = { cliModel: "claude/opus" };
  const openCode = { openCode: { source: "direct", model: "openai/sample" } } as const;
  for (const [chosen, ran] of [
    [{}, { account: idOf("codex", 2) }],
    [{ codexAccount: idOf("codex", 1) }, { account: idOf("codex", 1) }],
    // The Codex account stays in Settings, and says nothing of Claude's.
    [claude, { cli: "claude" }],
    [
      { ...claude, agentSetup: idOf("claude", 1) },
      { account: idOf("claude", 1), cli: "claude" },
    ],
    [
      { ...claude, agentSetup: idOf("claude", 2) },
      { account: idOf("claude", 2), cli: "claude" },
    ],
    [{ piModel: "openai/sample", agentSetup: idOf("pi", 1) }, { account: idOf("pi", 1) }],
    [{ ...openCode, agentSetup: idOf("opencode", 2) }, { account: idOf("opencode", 2) }],
  ] as const) {
    const { kept, add } = importOn(refuses, { ...ACCOUNTS, ...chosen });
    await add();
    await kept.find();
    const { phase } = await kept.open(null);
    assert.deepEqual(phase.kind === "answered" && phase.ran, ran);
  }
});

void test(
  "an AI changed while a file is still being read gets no CV, and the page says so",
  LIMIT,
  async () => {
    const claude = { cliModel: "claude/opus" };
    for (const change of [
      claude,
      { codexAccount: idOf("codex", 1) },
      { codexEffort: "high" },
      // The account the press named was removed.
      { codexAccounts: two("codex").slice(0, 1), codexAccount: undefined },
    ]) {
      let runs = 0;
      const { kept, use, settings } = importOn(() => {
        runs += 1;
        return finds();
      }, ACCOUNTS);
      const held = Promise.withResolvers<void>();
      const adding = kept.change(async (files) => {
        await held.promise;
        return files.add([{ name: FILE, bytes: BYTES }]);
      });
      const finding = kept.find(defaultAgent(ACCOUNTS));
      await use(({ codexAccount: _account, ...now }) => {
        const { codexAccount, ...rest } = { codexAccount: _account, ...change };
        return { ...now, ...rest, ...(codexAccount ? { codexAccount } : {}) };
      });
      held.resolve();
      await adding;
      const now = defaultAgent(settings.current());
      assert.deepEqual(await finding, { kind: "agentChanged", now });
      assert.equal(runs, 0);
      const { files, phase } = await kept.open(null);
      assert.deepEqual(
        [files.length, phase.kind === "answered" && phase.result.kind],
        [1, "agentChanged"],
      );
      assert.equal(kept.status(), "waits");
      // The next press goes to the AI the person sees now.
      assert.equal((await kept.find(now)).kind, "found");
    }
  },
);

void test("a change of Settings that names no other AI lets the run go on", LIMIT, async () => {
  const { kept, use } = importOn(finds, ACCOUNTS);
  const held = Promise.withResolvers<void>();
  const adding = kept.change(async (files) => {
    await held.promise;
    return files.add([{ name: FILE, bytes: BYTES }]);
  });
  const finding = kept.find();
  await use((now) => ({ ...now, appearance: "dark" }));
  held.resolve();
  await adding;
  assert.equal((await finding).kind, "found");
});

void test(
  "a refusal goes with the AI it was of, once the person picks another",
  LIMIT,
  async () => {
    const { kept, add, use } = importOn(refuses, ACCOUNTS);
    await add();
    await kept.find();
    assert.equal(kept.status(), "waits");
    await use((now) => ({ ...now, codexAccount: idOf("codex", 1) }));
    assert.equal(kept.status(), null);
    assert.deepEqual((await kept.open(null)).phase, { kind: "files" });
  },
);

void test(
  "a question about a provider waits, and goes once Settings name another AI",
  LIMIT,
  async () => {
    const { kept, add, use, heard } = importOn(asks);
    await add();
    await kept.find();
    const { phase } = await kept.open(null);
    assert.equal(phase.kind === "answered" && phase.result.kind, "provider");
    await use((now) => ({ ...now, appearance: "dark" }));
    assert.equal(kept.status(), "waits");
    // The page is not opened, and every sign outside it hears of the change.
    await use((now) => ({ ...now, cliModel: "claude/opus" }));
    assert.deepEqual([kept.status(), heard.at(-1)], [null, null]);
    assert.deepEqual((await kept.open(null)).phase, { kind: "files" });
  },
);

void test(
  "a page that names an earlier AI sends nothing, and says so until another is picked",
  LIMIT,
  async () => {
    const { kept, add, use } = importOn(finds, ACCOUNTS);
    await add();
    const named = defaultAgent({ ...ACCOUNTS, codexAccount: idOf("codex", 1) });
    const now = defaultAgent(ACCOUNTS);
    assert.deepEqual(await kept.find(named), { kind: "agentChanged", now });
    await use((settings) => ({ ...settings, appearance: "dark" }));
    assert.equal(kept.status(), "waits");
    await use((settings) => ({ ...settings, codexAccount: idOf("codex", 1) }));
    assert.equal(kept.status(), null);
    assert.equal((await kept.find(named)).kind, "found");
  },
);

void test(
  "a failure of an AI the person left during its run stays until they pick another",
  LIMIT,
  async () => {
    const ends = Promise.withResolvers<void>();
    const atWork = Promise.withResolvers<void>();
    const slowly = () =>
      fakeHarness([], { ended: "failed", released: () => ends.promise }, async () =>
        atWork.resolve(),
      );
    const { kept, add, use } = importOn(slowly, ACCOUNTS);
    await add();
    const finding = kept.find();
    await atWork.promise;
    await use((now) => ({ ...now, codexAccount: idOf("codex", 1) }));
    ends.resolve();
    assert.equal((await finding).kind, "refused");
    await use((now) => ({ ...now, appearance: "dark" }));
    assert.equal(kept.status(), "waits");
    // Another name for the account in use is no other agent.
    const renamed = two("codex").map((one) => ({ ...one, name: `${one.name} two` }));
    await use((now) => ({ ...now, codexAccounts: renamed }));
    assert.equal(kept.status(), "waits");
    await use((now) => ({ ...now, codexAccount: idOf("codex", 2) }));
    assert.equal(kept.status(), null);
  },
);

void test("an account renamed while a file is being opened still reads it", LIMIT, async () => {
  const { kept, use } = importOn(finds, ACCOUNTS);
  const held = Promise.withResolvers<void>();
  const adding = kept.change(async (files) => {
    await held.promise;
    return files.add([{ name: FILE, bytes: BYTES }]);
  });
  const finding = kept.find(defaultAgent(ACCOUNTS));
  const renamed = two("codex").map((one) => ({ ...one, name: `${one.name} two` }));
  await use((now) => ({ ...now, codexAccounts: renamed }));
  held.resolve();
  await adding;
  assert.equal((await finding).kind, "found");
});
