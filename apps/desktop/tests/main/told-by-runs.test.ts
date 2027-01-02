// What a run tells of its provider: refused as the tool is missing or signed out, or that it worked,
// which no check has to start a tool for. On made-up tools in a temporary folder.
import assert from "node:assert/strict";
import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { CodexGone } from "@applycalm/harness-bridge/codex/client";
import { CodexNotFound, CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { AcpFailure } from "@applycalm/harness-bridge/opencode/harness";
import { PiFailure } from "@applycalm/harness-bridge/pi/harness";
import { Effect, Exit } from "effect";
import type { PickedCodex } from "../../src/main/import-harness.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { codexEntry, toolTold } from "../../src/main/known-entries.ts";
import type { KnownStore, Told } from "../../src/main/known-providers.ts";
import { tellsOfRuns } from "../../src/main/told-by-runs.ts";
import { codex } from "../provider-fixtures.ts";
import { computer, grok, names, SIDE, tool, WORK } from "./known-computer.ts";

const SEARCH = {
  cwd: "/made-up",
  prompt: "",
  compactPrompt: "",
  task: "Find this job.",
  found: async () => undefined,
};
type Ends = Effect.Effect<"completed", unknown>;
const works: Ends = Effect.succeed("completed");
type TurnHow = [ends: Ends, picked?: PickedCodex, meanwhile?: (known: KnownStore) => void];

/**
 * Runs one turn that ends as `ends` says, on the computer's store, with `picked`. The person does
 * `meanwhile` as it works. Answers the setups whose list of models in memory it had dropped.
 */
async function forgets(
  on: ReturnType<typeof computer>,
  ...[ends, picked, meanwhile = () => undefined]: TurnHow
) {
  const known = on.start();
  const forgot: string[] = [];
  const cliCatalog = { forget: (key: string) => void forgot.push(key) };
  const work = Effect.andThen(
    Effect.sync(() => meanwhile(known)),
    ends,
  );
  const made: Harness<unknown> = { runTurn: () => work, runSearch: () => work };
  const harness: JobRunOptions["harness"] = () => made;
  const { place } = on;
  const setup = {
    harness,
    settings: place.settings,
    providers: {
      data: place.data,
      known,
      cliCatalog,
      answered: async (provider: string, account: string | null) =>
        void on.answered.push([provider, account]),
    },
  };
  const run = tellsOfRuns(setup).harness(undefined, false, picked).runSearch(SEARCH);
  const exit = await Effect.runPromiseExit(run);
  assert.equal(Exit.isSuccess(exit), ends === works);
  return forgot;
}

/** The same turn, with what is known at the next start of the app. */
async function turn(on: ReturnType<typeof computer>, ...how: TurnHow) {
  await forgets(on, ...how);
  return on.start().now();
}

const claudeFails = (step: string): Ends =>
  Effect.fail(new CliFailure({ provider: "claude", step }));
const signedOut: Ends = Effect.fail(new CodexSignedOut({ inFile: true }));
const noCodex: Ends = Effect.fail(new CodexNotFound({ message: "No Codex." }));

void test("a run refused for a missing tool or a sign-in is known at the next start too", async () => {
  const gone = computer("run-missing");
  rmSync(join(gone.bin, "codex"));
  assert.deepEqual(await turn(gone, noCodex), [
    { kind: "refused", provider: "codex", why: "missing" },
  ]);
  assert.deepEqual(await turn(computer("run-signed-out"), signedOut, { account: WORK }), [
    { kind: "refused", provider: "codex", account: WORK, why: "signedOut" },
  ]);
  const claude = { cliModel: "claude/opus" };
  assert.deepEqual(await turn(computer("run-claude"), claudeFails("sign-in"), claude), [
    { kind: "refused", provider: "claude", why: "signedOut" },
  ]);
  assert.deepEqual(await turn(computer("run-no-claude"), claudeFails("missing"), claude), [
    { kind: "refused", provider: "claude", why: "missing" },
  ]);
  const pi = { piModel: "acme/plain" };
  const noPi: Ends = Effect.fail(new PiFailure({ step: "missing" }));
  assert.deepEqual(await turn(computer("run-no-pi"), noPi, pi), [
    { kind: "refused", provider: "pi", why: "missing" },
  ]);
  const openCode = { openCode: { source: "direct", model: "acme/plain" } } as const;
  const noKey: Ends = Effect.fail(new AcpFailure({ step: "sign-in" }));
  assert.deepEqual(await turn(computer("run-no-key"), noKey, openCode), [
    { kind: "refused", provider: "opencode", vendor: "acme", why: "signedOut" },
  ]);
});

void test("a run that was refused drops the list of models in memory of its setup alone", async () => {
  const on = computer("run-forgets");
  assert.deepEqual(await forgets(on, signedOut), ["codex"]);
  assert.deepEqual(await forgets(on, signedOut, { account: WORK }), [WORK]);
  const claude = { cliModel: "claude/opus" };
  assert.deepEqual(await forgets(on, claudeFails("missing"), claude), ["claude"]);
  assert.deepEqual(await forgets(on, claudeFails("effort"), claude), []);
  assert.deepEqual(await forgets(on, works, claude), []);
});

void test("a Codex that is there and gave no answer in time is not missing", async () => {
  const on = computer("run-slow");
  assert.deepEqual(await turn(on, noCodex), []);
  // What a check said of the sign-in stands.
  on.start().asking("codex")(codexEntry(null, codex));
  await turn(on, noCodex);
  assert.deepEqual(names(on.start()), ["codex own"]);
});

void test("a run with no pick is of the account Settings names", async () => {
  const on = computer("run-chosen");
  on.change({ codexAccount: SIDE });
  assert.deepEqual(await turn(on, signedOut), [
    { kind: "refused", provider: "codex", account: SIDE, why: "signedOut" },
  ]);
});

void test("a run that failed another way tells nothing of the tool", async () => {
  const gone: Ends = Effect.fail(new CodexGone({ message: "It stopped." }));
  assert.deepEqual(await turn(computer("run-gone"), gone), []);
  const effort = claudeFails("effort");
  assert.deepEqual(await turn(computer("run-effort"), effort, { cliModel: "claude/opus" }), []);
});

void test("a run that worked ends what said its setup can't run, and nothing else", async () => {
  const on = computer("run-worked");
  await turn(on, signedOut);
  const store = on.start();
  store.asking("codex", WORK)(codexEntry(WORK, { ...codex, state: "signedOut" }));
  toolTold(store, "grok")(tool("grok"));
  store.asking("grok")({ ...grok, catalog: { state: "signedOut", models: [] } });
  assert.equal(on.start().now().length, 4);
  await turn(on, works);
  assert.deepEqual(names(on.start()), [`codex ${WORK}`, "tool grok", "models grok"]);
  await turn(on, works, { cliModel: "grok/two" });
  assert.deepEqual(names(on.start()), [`codex ${WORK}`, "tool grok"]);
  await turn(on, works, { account: WORK });
  assert.deepEqual(names(on.start()), ["tool grok"]);
});

const refused = (vendor: string) =>
  ({ kind: "refused", provider: "pi", vendor, why: "signedOut" }) as const;
const models = (id: string) => [{ id, name: "Plain", reasoningEfforts: [] }] as const;

void test("a missing key of one company says nothing of another's in the same tool", async () => {
  const on = computer("run-vendors");
  const on1 = { piModel: "mistral/plain" };
  const on2 = { piModel: "openai/plain" };
  const noKey: Ends = Effect.fail(new PiFailure({ step: "sign-in" }));
  assert.deepEqual(await turn(on, noKey, on1), [refused("mistral")]);
  assert.deepEqual(await turn(on, noKey, on2), [refused("mistral"), refused("openai")]);
  assert.deepEqual(await turn(on, works, on2), [refused("mistral")]);
  // A list of the models the keys run settles only the companies it names.
  const store = on.start();
  store.asking("pi")({ kind: "pi", models: models("openai/plain") });
  assert.deepEqual(names(store), ["refused", "pi"]);
  store.asking("pi")({ kind: "pi", models: models("mistral/plain") });
  assert.deepEqual(names(store), ["pi"]);
});

void test("a refusal outlives a check that began before it, and ends what an earlier one said", async () => {
  const on = computer("run-newer");
  const claude = { cliModel: "claude/opus" };
  const said = {
    kind: "cli",
    provider: "claude",
    catalog: { state: "models", models: [] },
  } as const;
  const checks: Told[] = [];
  const begins = (known: KnownStore) => void checks.push(known.asking("claude"));
  on.start().asking("claude")(said);
  await turn(on, claudeFails("sign-in"), claude, begins);
  assert.deepEqual(names(on.start()), ["refused"]);
  checks[0]?.(said);
  assert.deepEqual(names(on.start()), ["refused", "models claude"]);
});

void test("a run that met a usage limit shows that its sign-in works", async () => {
  const on = computer("run-limit");
  await turn(on, signedOut);
  assert.deepEqual(
    await turn(on, Effect.fail(new CodexTurnFailed({ message: "", limit: {} }))),
    [],
  );
});

void test("a run tells of the setup it started with, whatever the person changed meanwhile", async () => {
  const on = computer("run-changed");
  const other = join(on.homes.work, "codex");
  copyFileSync(join(on.bin, "codex"), other);
  const moves = () => on.change({ codexPath: other });
  // Signed out in the old tool, which says nothing of the new one.
  assert.deepEqual(await turn(on, signedOut, undefined, moves), []);
  on.change({ codexPath: join(on.bin, "codex") });
  // The old tool worked, and the new one is signed out all the same.
  const checks = (known: KnownStore) => {
    moves();
    known.asking("codex")(codexEntry(null, { ...codex, state: "signedOut" }));
  };
  await turn(on, works, undefined, checks);
  assert.deepEqual(names(on.start()), ["codex own"]);
});

void test("a check of the same setup, a sign-in and a new version of the tool end a refusal", async () => {
  const on = computer("run-checked");
  await turn(on, signedOut);
  const store = on.start();
  // The version alone says nothing of the sign-in.
  toolTold(store, "codex")(tool("codex"));
  store.asking("codex", WORK)(codexEntry(WORK, codex));
  assert.deepEqual(names(store), ["refused", "tool codex", `codex ${WORK}`]);
  store.asking("codex")(codexEntry(null, codex));
  assert.deepEqual(names(store), ["tool codex", `codex ${WORK}`, "codex own"]);
  await turn(on, signedOut);
  const next = on.start();
  next.signInChanged("codex");
  assert.deepEqual(names(next), ["tool codex", `codex ${WORK}`]);
  await turn(on, signedOut);
  on.plant("codex", "echo a new version of Codex");
  assert.deepEqual(names(on.start()), []);
});

const signedOutOf = (account: string | null) =>
  codexEntry(account, { ...codex, state: "signedOut" });

void test("a run that ends well leaves a warning that came after it began", async () => {
  const on = computer("run-older-worked");
  await turn(on, works, undefined, (known) => known.asking("codex")(signedOutOf(null)));
  assert.deepEqual(names(on.start()), ["codex own"]);
  // Another run began later and met the missing sign-in first.
  const other = computer("run-older-refused");
  await turn(other, works, undefined, (known) => known.running("codex", null).refused("signedOut"));
  assert.deepEqual(names(other.start()), ["refused"]);
});

void test("a run that fails says nothing over a sign-in that came after it began", async () => {
  const checked = computer("run-older-checked");
  await turn(checked, signedOut, undefined, (known) =>
    known.asking("codex")(codexEntry(null, codex)),
  );
  assert.deepEqual(names(checked.start()), ["codex own"]);
  const signsIn = computer("run-older-signed-in");
  await turn(signsIn, signedOut, undefined, (known) => known.signInChanged("codex"));
  assert.deepEqual(names(signsIn.start()), []);
  // A sign-in of another account says nothing of this one, and neither does the tool's version.
  const elsewhere = computer("run-older-elsewhere");
  await turn(elsewhere, signedOut, undefined, (known) => {
    known.signInChanged("codex", WORK);
    toolTold(known, "codex")(tool("codex"));
  });
  assert.deepEqual(names(elsewhere.start()).toSorted(), ["refused", "tool codex"]);
});

void test("a missing tool ends what was said of each company's key", async () => {
  const on = computer("run-missing-keys");
  const noKey: Ends = Effect.fail(new PiFailure({ step: "sign-in" }));
  await turn(on, noKey, { piModel: "mistral/plain" });
  await turn(on, noKey, { piModel: "openai/plain" });
  const noPi: Ends = Effect.fail(new PiFailure({ step: "missing" }));
  assert.deepEqual(await turn(on, noPi, { piModel: "openai/plain" }), [
    { kind: "refused", provider: "pi", why: "missing" },
  ]);
});

void test("a run that worked, or met a usage limit, says that someone is signed in to its account", async () => {
  const on = computer("run-answers");
  await turn(on, works, { cliModel: "claude/opus" });
  await turn(on, works, { account: WORK });
  await turn(on, signedOut);
  await turn(on, noCodex);
  assert.deepEqual(on.answered, [
    ["claude", null],
    ["codex", WORK],
  ]);
});

void test("a run that worked clears each setup on its sign-in, and no other", async () => {
  const id = "grok-0d8f2a6e-5b1c-4f7a-9e3d-000000000001";
  const on = computer("run-shares");
  on.change({ setups: [{ id, name: "Side", tool: { args: "--made-up" } }] });
  const grokFails: Ends = Effect.fail(new CliFailure({ provider: "grok", step: "sign-in" }));
  await turn(on, grokFails, { cliModel: "grok/two", account: id });
  await turn(on, signedOut);
  assert.deepEqual(await turn(on, works, { cliModel: "grok/two" }), [
    { kind: "refused", provider: "codex", why: "signedOut" },
  ]);
});
