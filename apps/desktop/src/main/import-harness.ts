// The harness a CV import runs: the person's own Codex (ARCHITECTURE §3.4), or in a test build the
// fake harness the end-to-end tests name, so a test never starts a real model (ENGINEERING §2.2).
import { existsSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { codexHarness } from "@applycalm/harness-bridge/codex/harness";
import {
  FakeCallSchema,
  fakeHarness,
  type FakeReply,
} from "@applycalm/harness-bridge/fake-harness";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Schema } from "effect";
import type { ConfirmedProvider } from "./cv-import-run.ts";

const Calls = Schema.Array(FakeCallSchema);
/**
 * One turn of the fake: its calls and the words it `says`, then the end of the turn, a wait until
 * it is stopped, or a wait until the file `endsWhen` names exists, which the test makes when the
 * turn is to end. The turn ends with Codex's word `ended`, completed unless it names another.
 */
const FakeTurnSchema = Schema.Struct({
  calls: Calls,
  says: Schema.optionalKey(Schema.String),
  waits: Schema.optionalKey(Schema.Boolean),
  endsWhen: Schema.optionalKey(Schema.String),
  ended: Schema.optionalKey(Schema.String),
});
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

type Env = Readonly<Record<string, string | undefined>>;

/** Writes each value as one line of JSON to the file `variable` names, in a test build only. */
function jsonLines(
  env: Env,
  testBuild: boolean,
  variable: string,
): ((value: unknown) => Promise<void>) | undefined {
  const file = testBuild ? env[variable] : undefined;
  if (file === undefined || file === "") return undefined;
  return (value) => appendFile(file, `${JSON.stringify(value)}\n`);
}

/**
 * Writes each fake turn's task as one line of JSON to the file the end-to-end tests name, so a test
 * reads what the agent was told. A person's build ignores the variable, as it ignores the fake.
 */
export const fakeTaskLog = (
  env: Env,
  testBuild: boolean,
): ((task: string) => Promise<void>) | undefined =>
  jsonLines(env, testBuild, "APPLYCALM_FAKE_TASKS");

/**
 * Writes what each of the fake's calls was answered, with its tool's name, as one line of JSON to
 * the file the end-to-end tests name, so a test reads what a tool answered. A person's build
 * ignores the variable.
 */
export const fakeReplyLog = (
  env: Env,
  testBuild: boolean,
): ((reply: FakeReply) => Promise<void>) | undefined =>
  jsonLines(env, testBuild, "APPLYCALM_FAKE_REPLIES");

// A watch of the folder missed a file made just as the watch started, so the file is looked for.
const CUE_LOOK_MS = 20;

/**
 * Resolves once `file` exists, and fails once `signal` aborts, so a test ends a fake turn on its
 * own cue with no fixed wait.
 */
export async function fileAppears(file: string, signal: AbortSignal): Promise<void> {
  while (!existsSync(file)) await setTimeout(CUE_LOOK_MS, undefined, { signal });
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
 * The app's Codex environment augmented for GUI launches (such as macOS Finder), where `PATH`
 * omits user CLI folders like `~/.local/bin` and Homebrew, plus ApplyCalm's managed tools folder.
 */
export function desktopCodexEnv(
  env: Readonly<Record<string, string | undefined>>,
  userData: string,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  const base = codexEnv(env);
  const home = base["HOME"] ?? homedir();
  const managedBin = join(userData, "tools", "codex", "node_modules", ".bin");
  const extras =
    platform === "win32"
      ? [managedBin]
      : [
          ...(home === "" ? [] : [join(home, ".local", "bin")]),
          "/opt/homebrew/bin",
          "/opt/homebrew/sbin",
          "/usr/local/bin",
          managedBin,
        ];
  const sep = platform === "win32" ? ";" : delimiter;
  const existing = (base["PATH"] ?? "").split(sep).filter((entry) => entry !== "");
  const merged = [...existing];
  for (const dir of extras) {
    if (!merged.includes(dir)) merged.push(dir);
  }
  return { ...base, PATH: merged.join(sep) };
}

export interface HarnessCallbacks {
  readonly told?: ((task: string) => Promise<void>) | undefined;
  readonly heard?: ((reply: FakeReply) => Promise<void>) | undefined;
  /** Reads the current Codex binary path and model override from Settings for each run. */
  readonly codex?:
    | (() => { readonly program?: string | undefined; readonly model?: string | undefined })
    | undefined;
}

/**
 * The harness of each turn: the fake's next turn when `turns` is given, which hands its task to
 * `told` and each call's reply to `heard`, otherwise the configured Codex binary (or `codex` on
 * PATH). `ownSetup` defaults to false so callers such as CV import always stay locked down.
 */
export function importHarness(
  turns: readonly [FakeTurn, ...FakeTurn[]] | undefined,
  env: Readonly<Record<string, string>>,
  callbacks: HarnessCallbacks = {},
): (confirmed: ConfirmedProvider | undefined, ownSetup?: boolean) => Harness<unknown> {
  let made = 0;
  return (confirmed, ownSetup = false) => {
    if (turns !== undefined) {
      const { calls, endsWhen, ...end } = turns[Math.min(made, turns.length - 1)] ?? turns[0];
      made += 1;
      const cue =
        endsWhen === undefined
          ? {}
          : { released: (signal: AbortSignal) => fileAppears(endsWhen, signal) };
      return fakeHarness(calls, { ...end, ...cue }, callbacks.told, callbacks.heard);
    }
    const provider = confirmed === undefined ? {} : { confirmedProvider: confirmed };
    const overrides = callbacks.codex?.();
    const program = overrides?.program?.trim() || "codex";
    const model = overrides?.model?.trim();
    return codexHarness({
      program,
      env,
      ownSetup,
      ...(model === undefined || model === "" ? {} : { model }),
      ...provider,
    });
  };
}
