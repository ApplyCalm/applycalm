// Only the test build can replace the selected harness with a script (ENGINEERING §2.2).
import { existsSync } from "node:fs";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { codexHarness } from "@applycalm/harness-bridge/codex/harness";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { providerAt } from "@applycalm/harness-bridge/codex/provider";
import { CodexNotFound } from "@applycalm/harness-bridge/codex/probe";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { FakeAskSchema } from "@applycalm/harness-bridge/fake-asks";
import {
  FakeCallSchema,
  fakeHarness,
  type FakeReply,
} from "@applycalm/harness-bridge/fake-harness";
import { cliHarness } from "@applycalm/harness-bridge/cli/harness";
import type { CliProvider, CliSetup } from "@applycalm/harness-bridge/cli/provider";
import { piHarness, type PiSetup, withoutPiKeys } from "@applycalm/harness-bridge/pi/harness";
import { openCodeHarness } from "@applycalm/harness-bridge/opencode/harness";
import type { Installation } from "@applycalm/harness-bridge/opencode/probe";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { ModelUseSchema } from "@applycalm/harness-bridge/token-usage";
import { Effect, Schema } from "effect";
import { LimitWindowSchema } from "../shared/limits.ts";
import { cliOf, type OpenCodeChoice } from "../shared/settings.ts";
import { cliRuns } from "./cli-runs.ts";
import { codexHome, type CodexSessions, UnusableHome } from "./codex-sessions.ts";
import { CodexHomeChanged, envFor } from "./codex-accounts.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import { lockedOut } from "./sign-in-file.ts";
import type { ToolReading } from "./own-tools.ts";
import { SecretUnreadable } from "./tool-secrets.ts";
import type { HarnessFor, TurnOf } from "./typed-turns.ts";

const Calls = Schema.Array(FakeCallSchema);
/**
 * One turn of the fake: its calls, or for a search turn the addresses each search `finds`, and
 * the words it `says`, then the end of the turn, a wait until
 * it is stopped, or a wait until the file `endsWhen` names exists, which the test makes when the
 * turn is to end. The turn ends with Codex's word `ended`, completed unless it names another.
 * A turn that is stopped makes the file `stopAsked` names, so the test knows the stop began, and
 * ends once the file `stopsWhen` names exists, as Codex takes a while to exit. A turn with
 * `failsWith` fails after its calls, as Codex ends a turn as failed and says those words. A turn
 * with `startsWhen` makes the file `startAsked` names as its harness starts, so the test knows
 * the turn's tools are up, and starts once the file `startsWhen` names exists. A turn with
 * `unconfirmedProvider`, an address, or `unconfirmedService`, the service of one ApplyCalm cannot
 * tell the address of, fails as Codex's check of a provider nobody confirmed does. A turn makes the
 * requests of `asks`, in Codex's own shapes, before its calls, or after them with `afterCalls`.
 */
const FakeTurnSchema = Schema.Struct({
  calls: Calls,
  /** The application whose turn it is. With none, it is of any that has no turns of its own. */
  application: Schema.optionalKey(Schema.Number),
  asks: Schema.optionalKey(Schema.Array(FakeAskSchema)),
  unconfirmedProvider: Schema.optionalKey(Schema.String),
  unconfirmedService: Schema.optionalKey(Schema.String),
  textOnly: Schema.optionalKey(Schema.Boolean),
  finds: Schema.optionalKey(Schema.Array(Schema.Array(Schema.String))),
  says: Schema.optionalKey(Schema.String),
  waits: Schema.optionalKey(Schema.Boolean),
  endsWhen: Schema.optionalKey(Schema.String),
  /** The turn takes words while it works, and its agent has them once this file exists. */
  readsWhen: Schema.optionalKey(Schema.String),
  startsWhen: Schema.optionalKey(Schema.String),
  startAsked: Schema.optionalKey(Schema.String),
  stopsWhen: Schema.optionalKey(Schema.String),
  stopAsked: Schema.optionalKey(Schema.String),
  failsWith: Schema.optionalKey(Schema.String),
  /** The usage limits the turn tells of, and the one it ends at after its calls. */
  limits: Schema.optionalKey(Schema.Array(LimitWindowSchema)),
  /** What the turn tells it used, as it starts. */
  usage: Schema.optionalKey(Schema.Array(ModelUseSchema)),
  limitAt: Schema.optionalKey(
    Schema.Struct({ said: Schema.String, resetsAt: Schema.optionalKey(Schema.String) }),
  ),
  /** A program the turn runs beside its calls, as a harness runs its agent. */
  program: Schema.optionalKey(Schema.String),
  ended: Schema.optionalKey(Schema.String),
});
export type FakeTurn = typeof FakeTurnSchema.Type;
/**
 * The calls every turn makes, or each turn in order, the last one again after that. The turns that
 * name an application have an order of their own.
 */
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

/**
 * Resolves once `file` exists or `quitting` aborts. A stopped turn waits here, and the app's quit
 * waits for every turn, so a test that never makes the file still leaves no app behind.
 */
export async function fileOrQuit(file: string, quitting: AbortSignal | undefined): Promise<void> {
  const held = () => !existsSync(file) && quitting?.aborted !== true;
  while (held()) await setTimeout(CUE_LOOK_MS);
}

/** The owner reserved the three direct provider keys for Pi, including during sign-in checks. */
export function codexEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const defined = Object.entries(env).flatMap(([name, value]) =>
    value === undefined ? [] : [[name, value]],
  );
  return withoutPiKeys(Object.fromEntries(defined));
}

/**
 * The app's Codex environment augmented for GUI launches (such as macOS Finder), where `PATH`
 * omits user CLI folders like `~/.local/bin` and Homebrew.
 */
export function desktopCodexEnv(
  env: Readonly<Record<string, string | undefined>>,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  const base = codexEnv(env);
  if (platform === "win32") {
    // Node passes only the first spelling to the child. A named home must replace every spelling.
    return Object.fromEntries(
      Object.entries(base).map(([name, value]) => [
        /^(?:CODEX_HOME|USERPROFILE)$/iu.test(name) ? name.toUpperCase() : name,
        value,
      ]),
    );
  }
  const home = base["HOME"] ?? homedir();
  const extras = [
    ...(home === "" ? [] : [join(home, ".local", "bin")]),
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    "/usr/local/bin",
  ];
  const merged = (base["PATH"] ?? "").split(delimiter).filter((entry) => entry !== "");
  for (const dir of extras) {
    if (!merged.includes(dir)) merged.push(dir);
  }
  return { ...base, PATH: merged.join(delimiter) };
}

// A run with no Codex found says so, and never starts another codex from the PATH.
const missing = Effect.fail(new CodexNotFound({ message: "ApplyCalm found no Codex." }));
const noCodex: Harness<CodexNotFound> = { runTurn: () => missing, runSearch: () => missing };

/** The Codex Settings finds, or null when it finds none, and the model, effort and speed saved. */
export interface CodexChoice {
  readonly program: string | null;
  /** The environment of its runs, or undefined for the app's own. */
  readonly env?: Readonly<Record<string, string>> | undefined;
  /** The launch arguments the person typed. */
  readonly args?: readonly string[] | undefined;
  /** The models the person typed, which run though Codex's own list lacks them. */
  readonly customModels?: readonly string[] | undefined;
  /** The Codex account's home, or undefined for the person's own. */
  readonly home?: string | undefined;
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
  readonly serviceTier?: string | undefined;
}

const kept = (value: string | undefined) => {
  const clean = value?.trim() ?? "";
  return clean === "" ? undefined : clean;
};

/** The model, effort and speed a run asks Codex for. Each one left empty is Codex's own. */
export function chosenSetup(choice: CodexChoice) {
  const model = kept(choice.model);
  const effort = kept(choice.effort);
  const serviceTier = kept(choice.serviceTier);
  return {
    ...(model === undefined ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
    ...(serviceTier === undefined ? {} : { serviceTier }),
  };
}

/** The account and traits an application picked, which a run uses in place of Settings'. */
export type PickedCodex = Omit<CodexChoice, "program" | "env" | "args" | "customModels"> & {
  /**
   * The id of the setup the person added, whose own fields the tool starts with. Left out for a
   * provider's own, as two Codex accounts can share a home.
   */
  readonly account?: string;
  readonly openCode?: OpenCodeChoice;
  readonly piModel?: string;
  readonly cliModel?: string;
};

export interface HarnessCallbacks {
  readonly sessions?: CodexSessions;
  readonly told?: ((task: string) => Promise<void>) | undefined;
  readonly heard?: ((reply: FakeReply) => Promise<void>) | undefined;
  /** Aborts as the app quits, which ends a stop the fake holds. */
  readonly quitting?: AbortSignal | undefined;
  readonly pi?: (tools?: ToolReading) => {
    setup: PiSetup | undefined;
    keys: Readonly<Record<string, string>>;
  };
  readonly openCode?: (tools?: ToolReading) => Installation | undefined;
  readonly cli?: (provider: CliProvider, tools?: ToolReading) => CliSetup | undefined;
  readonly deletionFailed?: () => void;
  /** Reads Settings' Codex choice for each run. */
  readonly codex?: ((tools?: ToolReading) => CodexChoice) | undefined;
  /** Whether Codex may start in an account's home now, asked before each turn (§3.4). */
  readonly homeHolds?: ((home: string) => Promise<boolean>) | undefined;
}

/**
 * Starts no turn, Codex's or a test build's scripted one, in a home that no longer holds. The
 * harness is made once its home holds, so a scripted turn refused here is the next harness's.
 */
function homeChecked(
  make: () => Harness<unknown>,
  home: string | undefined,
  holds: HarnessCallbacks["homeHolds"],
): Harness<unknown> {
  if (home === undefined || holds === undefined) return make();
  let made: Harness<unknown> | undefined;
  const harness = () => (made ??= make());
  const first = <A>(run: (held: Harness<unknown>) => Effect.Effect<A, unknown>) =>
    Effect.flatMap(Effect.tryPromise({ try: () => holds(home), catch: (error) => error }), (held) =>
      held ? run(harness()) : Effect.fail(new CodexHomeChanged({ home })),
    );
  return {
    runTurn: (turn) => first((held) => held.runTurn(turn)),
    runSearch: (turn) => first((held) => held.runSearch(turn)),
  };
}

// Codex reads a sign-in file it can't open as none, so its sign-out names the file then.
const lockedFail = (error: unknown, home: string) =>
  Effect.flatMap(
    Effect.tryPromise({ try: () => lockedOut(error, home), catch: (failure) => failure }),
    Effect.fail,
  );

function sessionChecked(
  harness: Harness<unknown>,
  env: Readonly<Record<string, string>>,
  sessions: CodexSessions | undefined,
  accountHome: string | undefined,
): Harness<unknown> {
  if (!sessions) return harness;
  const use = (task: Effect.Effect<string, unknown>) =>
    Effect.flatMap(
      Effect.tryPromise({
        try: async () => {
          // Codex reads an empty CODEX_HOME as the default home, which no account may stand for.
          if (accountHome === "") throw new UnusableHome();
          return codexHome(envFor(env, accountHome));
        },
        catch: (error) =>
          error instanceof UnusableHome && accountHome !== undefined
            ? new CodexHomeChanged({ home: accountHome })
            : error,
      }),
      (home) => sessions.during(home, task.pipe(Effect.catch((error) => lockedFail(error, home)))),
    );
  return {
    runTurn: (turn) => use(harness.runTurn(turn)),
    runSearch: (turn) => use(harness.runSearch(turn)),
  };
}

/** The Codex `choice` names, in the home it names, or none when it names no program. */
function codexOf(
  env: Readonly<Record<string, string>>,
  choice: CodexChoice | undefined,
  confirmed: ConfirmedProvider | undefined,
  ownSetup: boolean,
): Harness<unknown> {
  const program = choice?.program?.trim() ?? "";
  if (choice === undefined || program === "") return noCodex;
  return codexHarness({
    program,
    env: envFor(env, choice.home),
    ownSetup,
    ...(choice.args === undefined ? {} : { args: choice.args }),
    ...(choice.customModels === undefined ? {} : { customModels: choice.customModels }),
    ...chosenSetup(choice),
    ...(confirmed === undefined ? {} : { confirmedProvider: confirmed }),
  });
}

/** How a scripted turn starts and ends: on the files it names, or failed with the words it gives. */
function fakeEnd(script: Omit<FakeTurn, "calls">, quitting: AbortSignal | undefined) {
  const { endsWhen, readsWhen, startsWhen, startAsked, stopsWhen, stopAsked, ...rest } = script;
  const { failsWith, limitAt, ...end } = rest;
  const taking =
    readsWhen === undefined
      ? {}
      : { reads: (signal: AbortSignal) => fileAppears(readsWhen, signal) };
  const cue =
    endsWhen === undefined
      ? {}
      : { released: (signal: AbortSignal) => fileAppears(endsWhen, signal) };
  const starts = async (signal: AbortSignal) => {
    if (startAsked !== undefined) await writeFile(startAsked, "");
    if (startsWhen !== undefined) await fileAppears(startsWhen, signal);
  };
  const late = startsWhen === undefined && startAsked === undefined ? {} : { starts };
  const halted = async () => {
    if (stopAsked !== undefined) await writeFile(stopAsked, "");
    if (stopsWhen !== undefined) await fileOrQuit(stopsWhen, quitting);
  };
  const hold = stopsWhen === undefined && stopAsked === undefined ? {} : { halted };
  const said = limitAt?.said ?? failsWith;
  const limit = limitAt === undefined ? {} : { limit: limitAt };
  const failed =
    said === undefined ? {} : { stops: new CodexTurnFailed({ message: said, ...limit }) };
  return { ...end, ...cue, ...taking, cued: fileAppears, ...late, ...hold, ...failed };
}

/**
 * An application's pick names its own home, undefined for the person's own, and its traits. What
 * starts Codex and the models the person typed come from the settings alone.
 */
function choiceOf(
  settings: CodexChoice | undefined,
  picked: PickedCodex | undefined,
): CodexChoice | undefined {
  if (settings === undefined || picked === undefined) return settings;
  const { program, env, args, customModels } = settings;
  return { ...picked, program, env, args, customModels };
}

/** A start that finds a saved value it cannot read fails as a turn does, and starts nothing. */
function unlessUnreadable(make: () => Harness<unknown>): Harness<unknown> {
  try {
    return make();
  } catch (error) {
    if (!(error instanceof SecretUnreadable)) throw error;
    const failed = Effect.fail(error);
    return { runTurn: () => failed, runSearch: () => failed };
  }
}

/** Gives the next of `turns` for an application: of its own, or of those that name none. */
function fakesInOrder(turns: readonly FakeTurn[]) {
  const made = new Map<number | undefined, number>();
  return (application: number | undefined): FakeTurn => {
    const own = turns.find((turn) => turn.application === application)?.application;
    const theirs = turns.filter((turn) => turn.application === own);
    const at = made.get(own) ?? 0;
    made.set(own, at + 1);
    const turn = theirs[at] ?? theirs.at(-1);
    if (turn === undefined) throw new Error("The file names no turn for this application.");
    return turn;
  };
}

/**
 * The harness of each turn: the fake's next turn when `turns` is given, which hands its task to
 * `told` and each call's reply to `heard`, otherwise the selected OpenCode or Codex installation. A missing
 * program or a changed account home stops the run. `ownSetup` defaults to false so callers such as CV import always stay locked down.
 */
export function importHarness(
  turns: readonly [FakeTurn, ...FakeTurn[]] | undefined,
  env: Readonly<Record<string, string>>,
  callbacks: HarnessCallbacks = {},
): HarnessFor<ConfirmedProvider | undefined> {
  const nextOf = fakesInOrder(turns ?? []);
  const nextFake = (application: number | undefined, ownSetup = false) => {
    const turn = nextOf(application);
    const { calls, unconfirmedProvider: address, unconfirmedService: service, ...script } = turn;
    if (address !== undefined || service !== undefined) {
      const to = { name: null, address: address ?? null, ...(service ? { service } : {}) };
      const provider = Effect.runSync(providerAt(to));
      return fakeHarness([], { fails: new ProviderNotConfirmed(provider) });
    }
    const end = { ...fakeEnd(script, callbacks.quitting), ownSetup };
    return fakeHarness(calls, end, callbacks.told, callbacks.heard);
  };
  const harnessFor = (
    confirmed: ConfirmedProvider | undefined,
    ownSetup: boolean,
    picked: PickedCodex | undefined,
    { tools, application }: TurnOf = {},
  ): Harness<unknown> => {
    if (picked?.piModel) {
      const access = callbacks.pi?.(tools);
      const setup = access?.setup && { ...access.setup, ownSetup };
      const pi = piHarness(setup, access?.keys ?? {}, picked.piModel, picked.effort);
      if (!turns) return pi;
      const fake = nextFake(application, ownSetup);
      return { runTurn: fake.runTurn, runSearch: pi.runSearch };
    }
    if (picked?.cliModel) {
      const provider = cliOf(picked.cliModel);
      const found = provider && callbacks.cli?.(provider, tools);
      const setup = found && { ...found, ownSetup };
      const cli = cliHarness(() => setup, picked.cliModel, picked.effort);
      if (!cli || !provider) throw new Error("The saved model names no provider ApplyCalm runs.");
      return cliRuns.counting(provider, turns ? nextFake(application, ownSetup) : cli);
    }
    if (picked?.openCode) {
      const { effort } = picked;
      const choice = { ...picked.openCode, ...(effort === undefined ? {} : { effort }) };
      if (turns) return nextFake(application, ownSetup);
      const found = callbacks.openCode?.(tools);
      return openCodeHarness(found && { ...found, ownSetup }, choice, callbacks.deletionFailed);
    }
    const choice = choiceOf(callbacks.codex?.(tools), picked);
    if (!turns && !choice?.program?.trim()) return noCodex;
    const own = choice?.env ?? env;
    const asks = ownSetup || (choice?.args?.length ?? 0) > 0;
    const make = () =>
      turns === undefined ? codexOf(own, choice, confirmed, ownSetup) : nextFake(application, asks);
    // A home that no longer holds gets no check file, so its own check comes first.
    const checked = () => sessionChecked(make(), own, callbacks.sessions, choice?.home);
    return homeChecked(checked, choice?.home, callbacks.homeHolds);
  };
  return (confirmed, ownSetup = false, picked, of) =>
    unlessUnreadable(() => harnessFor(confirmed, ownSetup, picked, of));
}
