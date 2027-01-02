// Who is signed in, as the checks and the runs tell it to the waiting line. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { onSameTool } from "../../src/main/known-stamps.ts";
import { choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import { isSignedOut, watchSignIns } from "../../src/main/signed-out.ts";
import type { KnownEntry, KnownProviders } from "../../src/shared/known-providers.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { Setup } from "../../src/shared/setups.ts";
import { computer } from "./known-computer.ts";

const refused: KnownEntry = { kind: "refused", provider: "grok", why: "signedOut" };
const answer = (state: "models" | "signedOut"): KnownEntry => ({
  kind: "cli",
  provider: "grok",
  catalog: { state, models: state === "models" ? [{ id: "grok/sample", name: "Sample" }] : [] },
});
const pi = (...ids: string[]): KnownEntry => ({
  kind: "pi",
  models: ids.map((id) => ({ id, name: id, reasoningEfforts: [] })),
});

void test("the line is looked at each time an account is signed out, fine or unknown by now", () => {
  let known: KnownProviders = [];
  const listeners = new Set<(known: KnownProviders) => void>();
  let looks = 0;
  const stop = watchSignIns(
    {
      byAge: () => known,
      hear: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    () => (looks += 1),
  );
  const looksAfter = (...next: KnownEntry[]) => {
    known = next;
    const before = looks;
    for (const listener of listeners) listener(known);
    return looks - before;
  };
  // Settings alone can hold a sign-out, which a good answer then ends.
  assert.equal(looksAfter(answer("models")), 1);
  assert.equal(looksAfter(answer("models")), 0);
  assert.equal(looksAfter(answer("signedOut")), 1);
  assert.equal(looksAfter(), 1);
  assert.equal(looksAfter(refused), 1);
  // The key of one company for Pi says nothing of another's.
  assert.equal(looksAfter(refused, pi("openai/sample")), 1);
  assert.equal(looksAfter(refused, pi("openai/sample", "openai/other")), 0);
  assert.equal(looksAfter(refused, pi("openai/sample", "mistral/sample")), 1);
  stop();
  assert.equal(looksAfter(), 0);
});

const TWIN = "claude-0d8f2a6e-5b1c-4f7a-9e3d-000000000001";
const KEYED = "claude-0d8f2a6e-5b1c-4f7a-9e3d-000000000002";
const PI = ["pi-0d8f2a6e-5b1c-4f7a-9e3d-000000000003", "pi-0d8f2a6e-5b1c-4f7a-9e3d-000000000004"];
const withKey = (id: string, name: string, variable: string): Setup => ({
  id,
  name,
  tool: { variables: [{ name: variable, value: `sample-${name}`, sensitive: false }] },
});

/**
 * A computer with Claude Code as it is, a twin on the same sign-in and one with a key of its own, and
 * two setups of Pi, each with its own key.
 */
function setups(name: string) {
  const on = computer(name);
  on.change({
    setups: [
      { id: TWIN, name: "Twin" },
      withKey(KEYED, "Keyed", "ANTHROPIC_API_KEY"),
      ...PI.map((id, at) => withKey(id, `Pi ${String(at)}`, "OPENAI_API_KEY")),
    ],
  });
  const store = on.start();
  /** Whether the line waits for a sign-in to the setup `account` of `provider`. */
  const waits = (account: string | null, provider: "claude" | "pi" = "claude") => {
    const { settings } = on.place;
    const own = { account, effort: null, serviceTier: null } as const;
    const agent: Agent =
      provider === "pi"
        ? { ...own, pi: true, model: "openai/sample" }
        : { ...own, cli: "claude", model: "claude/opus" };
    return isSignedOut(
      { settings, providers: { known: store } },
      runAgent("", settings(), choiceOfShown(agent)),
      onSameTool(on.place, provider, account),
    );
  };
  return { on, store, waits };
}

const claude = (account: string | null, state: "models" | "signedOut" = "models"): KnownEntry => ({
  kind: "cli",
  provider: "claude" satisfies CliProvider,
  ...(account === null ? {} : { account }),
  catalog: { state, models: state === "models" ? [{ id: "claude/opus", name: "Opus" }] : [] },
});

void test("a run that worked frees the setups on its sign-in, and none with another key", async () => {
  const { store, waits } = setups("worked-shares");
  for (const account of [null, TWIN, KEYED]) store.running("claude", account).refused("signedOut");
  for (const account of PI) store.running("pi", account, "openai").refused("signedOut");
  store.running("claude", null).worked();
  store.running("pi", PI[0] ?? null, "openai").worked();
  assert.deepEqual(
    [await waits(null), await waits(TWIN), await waits(KEYED)],
    [false, false, true],
  );
  assert.deepEqual(await Promise.all(PI.map((id) => waits(id, "pi"))), [false, true]);
});

void test("a check that began before a sign-out undoes nothing of it", async () => {
  const { on, store, waits } = setups("late-check");
  const late = [null, TWIN].map((account) => [account, store.asking("claude", account)] as const);
  on.change({ signedIn: { claude: "2026-12-30T15:00:00.000Z" }, signedOut: ["claude"] });
  store.signInChanged("claude", null, "signedOut");
  for (const [account, told] of late) told(claude(account));
  assert.deepEqual([store.now(), await waits(null), await waits(TWIN)], [[], true, true]);
});

void test("a check of one setup that finds the account ends what another was refused before", async () => {
  const { store, waits } = setups("check-shares");
  // A run of the twin was refused, and a check of it found nobody.
  store.running("claude", TWIN).refused("signedOut");
  store.asking("claude", TWIN)(claude(TWIN, "signedOut"));
  store.running("claude", KEYED).refused("signedOut");
  store.asking("claude")(claude(null));
  // The next check of that one fails, which brings nothing back.
  store.forget("claude", "cli");
  assert.deepEqual(
    [await waits(null), await waits(TWIN), await waits(KEYED)],
    [false, false, true],
  );
});

void test("a check that began before another setup was refused is the older word", async () => {
  const { store, waits } = setups("refused-beside");
  const told = store.asking("claude");
  store.running("claude", TWIN).refused("signedOut");
  told(claude(null));
  assert.deepEqual([await waits(null), await waits(TWIN)], [true, true]);
});
