// What a run tells of its provider: refused as the tool is missing or signed out, or that it worked,
// which no check has to start a tool for. On made-up tools in a temporary folder.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { CodexGone } from "@applycalm/harness-bridge/codex/client";
import { CodexNotFound, CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Effect, Exit } from "effect";
import type { PickedCodex } from "../../src/main/import-harness.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { codexEntry, toolTold } from "../../src/main/known-entries.ts";
import { tellsOfRuns } from "../../src/main/told-by-runs.ts";
import { codex, computer, grok, names, SIDE, tool, WORK } from "./known-computer.ts";

const SEARCH = {
  cwd: "/made-up",
  prompt: "",
  compactPrompt: "",
  task: "Find this job.",
  found: async () => undefined,
};
type Ends = Effect.Effect<"completed", unknown>;
const works: Ends = Effect.succeed("completed");

/** Runs one turn that ends as `ends` says, on the computer's store, with `picked`. */
async function turn(on: ReturnType<typeof computer>, ends: Ends, picked?: PickedCodex) {
  const known = on.start();
  const made: Harness<unknown> = { runTurn: () => ends, runSearch: () => ends };
  const harness: JobRunOptions["harness"] = () => made;
  const { place } = on;
  const setup = { harness, settings: place.settings, providers: { data: place.data, known } };
  const run = tellsOfRuns(setup).harness(undefined, false, picked).runSearch(SEARCH);
  const exit = await Effect.runPromiseExit(run);
  assert.equal(Exit.isSuccess(exit), ends === works);
  return on.start().now();
}

const claudeFails = (step: string): Ends =>
  Effect.fail(new CliFailure({ provider: "claude", step }));
const signedOut: Ends = Effect.fail(new CodexSignedOut({ inFile: true }));

void test("a run refused for a missing tool or a sign-in is known at the next start too", async () => {
  const noCodex: Ends = Effect.fail(new CodexNotFound({ message: "No Codex." }));
  assert.deepEqual(await turn(computer("run-missing"), noCodex), [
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
