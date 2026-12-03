// The harness a CV import runs: the person's own Codex (ARCHITECTURE §3.4), or in a test build the
// fake harness the end-to-end tests name, so a test never starts a real model (ENGINEERING §2.2).
import { appendFile, readFile } from "node:fs/promises";
import { codexHarness } from "@applycalm/harness-bridge/codex/harness";
import { FakeCallSchema, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Schema } from "effect";
import type { ConfirmedProvider } from "./cv-import-run.ts";

const Calls = Schema.Array(FakeCallSchema);
/** One turn of the fake: its calls, then the end of the turn, or a wait until it is stopped. */
const FakeTurnSchema = Schema.Struct({ calls: Calls, waits: Schema.optionalKey(Schema.Boolean) });
export type FakeTurn = typeof FakeTurnSchema.Type;
/** The calls every turn makes, or each turn in order, the last one again after that. */
const FakeScript = Schema.Union([
  Calls,
  Schema.Struct({ turns: Schema.NonEmptyArray(FakeTurnSchema) }),
]);
const parseScript = Schema.decodeUnknownSync(Schema.fromJsonString(FakeScript));

/**
 * The turns of the fake harness, from the file the end-to-end tests name, in a test build only.
 * A person's build ignores the variable, so no other program can swap their Codex for a fake.
 */
export async function fakeTurns(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): Promise<readonly [FakeTurn, ...FakeTurn[]] | undefined> {
  const file = testBuild ? env["APPLYCALM_FAKE_HARNESS"] : undefined;
  if (file === undefined || file === "") return undefined;
  const script = parseScript(await readFile(file, "utf8"));
  return "turns" in script ? script.turns : [{ calls: script }];
}

/**
 * Writes each fake turn's task as one line of JSON to the file the end-to-end tests name, so a test
 * reads what the agent was told. A person's build ignores the variable, as it ignores the fake.
 */
export function fakeTaskLog(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): ((task: string) => Promise<void>) | undefined {
  const file = testBuild ? env["APPLYCALM_FAKE_TASKS"] : undefined;
  if (file === undefined || file === "") return undefined;
  return (task) => appendFile(file, `${JSON.stringify(task)}\n`);
}

/** The app's environment as Codex takes it: every variable that is set. */
export function codexEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]])),
  );
}

/**
 * The harness of each turn: the fake's next turn when `turns` is given, which hands its task to
 * `told`, otherwise the `codex` on the PATH.
 */
export function importHarness(
  turns: readonly [FakeTurn, ...FakeTurn[]] | undefined,
  env: Readonly<Record<string, string>>,
  told?: (task: string) => Promise<void>,
): (confirmed: ConfirmedProvider | undefined) => Harness<unknown> {
  let made = 0;
  return (confirmed) => {
    if (turns !== undefined) {
      const { calls, waits = false } = turns[Math.min(made, turns.length - 1)] ?? turns[0];
      made += 1;
      return fakeHarness(calls, { waits }, told);
    }
    const provider = confirmed === undefined ? {} : { confirmedProvider: confirmed };
    return codexHarness({ program: "codex", env, ...provider });
  };
}
