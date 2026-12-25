// Codex's own check for Settings, which reads its sign-in and models, and its sign-in methods. The
// caller finds the tool (provider-find.ts), so Settings and the runs use the same Codex.
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { makeCodexClient } from "@applycalm/harness-bridge/codex/client";
import {
  Catalog,
  lockedAnswer,
  probeLaunchArguments,
} from "@applycalm/harness-bridge/codex/lockdown";
import { startCodex } from "@applycalm/harness-bridge/codex/process";
import { modelTraits } from "@applycalm/harness-bridge/codex/traits";
import {
  type CodexModelOption,
  inspectCodex,
  parseCodexVersion,
  signOutCodex,
  startCodexApiKeyLogin,
  startCodexChatGptLogin,
} from "@applycalm/harness-bridge/codex/probe";
import { Cause, Effect, Exit, Fiber, Option, type Redacted, Result, Schema } from "effect";
import type {
  CodexOverview,
  CodexSignInResult,
  CodexModelOption as RunnableModel,
} from "../shared/settings-info.ts";
import { planOf } from "../shared/codex-plan.ts";
import { isMissing } from "./file-errors.ts";
import type { CodexSessions } from "./codex-sessions.ts";
import { lockedNamed } from "./sign-in-file.ts";

const runFile = promisify(execFile);
const PROBE_TIMEOUT_MS = 15_000;
const LOGIN_TIMEOUT_MS = 5 * 60_000;

/** Picks the effective model: Settings override, then Codex config, then Codex default. */
export function chooseActiveModel(
  selectedModel: string | null,
  configuredModel: string | null,
  models: readonly CodexModelOption[],
): string | null {
  const chosen = selectedModel?.trim() ?? "";
  if (chosen !== "") return chosen;
  const configured = configuredModel?.trim() ?? "";
  if (configured !== "") return configured;
  return models.find((item) => item.isDefault)?.id ?? null;
}

/**
 * The models Codex lists that a locked run can start: those in the catalog its Codex carries,
 * each with the efforts and speeds its entry there offers.
 */
export function runnableModels(
  listed: readonly CodexModelOption[],
  bundled: typeof Catalog.Type,
): readonly RunnableModel[] {
  return listed.flatMap((model) => {
    const entry = bundled.models.find((candidate) => candidate["slug"] === model.id);
    return entry === undefined ? [] : [{ ...model, ...modelTraits(entry) }];
  });
}

/**
 * The catalog a locked run takes its model from, which `model/list` may list more than. An
 * interrupted read stops the command, so a Codex that hangs there never outlives its overview.
 */
export const bundledCatalog = (
  program: string,
  cwd: string,
  env: Readonly<Record<string, string>>,
) =>
  Effect.tryPromise((signal) =>
    runFile(program, ["debug", "models", "--bundled"], {
      cwd,
      env,
      maxBuffer: 64 * 1024 * 1024,
      signal,
    }),
  ).pipe(
    Effect.flatMap((printed) =>
      Schema.decodeUnknownEffect(Schema.fromJsonString(Catalog))(printed.stdout),
    ),
  );

export interface ProbeOverviewInput {
  /** The Codex the caller found, or null when it found none. */
  readonly binaryPath: string | null;
  readonly configuredPath: string | null;
  readonly selectedModel: string | null;
  readonly env: Readonly<Record<string, string>>;
  /** The launch arguments the person typed for Codex. */
  readonly args?: readonly string[];
  readonly runsDir: string;
  readonly signal?: AbortSignal;
  readonly expectedHome?: string;
  /** The person asked to see the account's email and plan. */
  readonly details?: boolean;
  readonly homeStillMatches?: () => Promise<boolean>;
  /** The folder whose sign-in file a signed-out answer names when Codex keeps it and can't open it. */
  readonly lockedAt?: string;
}

function emptyOverview(
  input: Pick<ProbeOverviewInput, "configuredPath" | "selectedModel">,
  state: "missing" | "error" | "homeChanged",
  binaryPath: string | null,
  version: string,
): CodexOverview {
  return {
    state,
    binaryPath,
    configuredPath: input.configuredPath,
    version,
    signedIn: false,
    accountKind: null,
    selectedModel: input.selectedModel,
    activeModel: input.selectedModel,
    ownModel: null,
    configuredEffort: null,
    configuredServiceTier: null,
    models: [],
    checkedAt: new Date().toISOString(),
    missingFiles: false,
  };
}

/** What Codex's npm package (codex-cli/bin/codex.js) throws when its platform package is gone. */
const MISSING_PLATFORM_PACKAGE = "Missing optional dependency";

/** Whether a failed run said so. Only this answer leaves main, as the output names the home. */
function saysFilesMissing(error: unknown): boolean {
  if (!(error instanceof Error) || !("stderr" in error)) return false;
  return typeof error.stderr === "string" && error.stderr.includes(MISSING_PLATFORM_PACKAGE);
}

type VersionRead =
  | { readonly kind: "ok"; readonly version: string }
  | { readonly kind: "missing" }
  | { readonly kind: "error"; readonly missingFiles: boolean };

async function readVersionLine(
  binaryPath: string,
  env: Readonly<Record<string, string>>,
  signal?: AbortSignal,
): Promise<VersionRead> {
  try {
    const { stdout } = await runFile(binaryPath, ["--version"], { env, timeout: 5000, signal });
    return { kind: "ok", version: parseCodexVersion(stdout) };
  } catch (error) {
    if (isMissing(error)) return { kind: "missing" };
    return { kind: "error", missingFiles: saysFilesMissing(error) };
  }
}

export const unavailableOverview = (
  input: Pick<ProbeOverviewInput, "binaryPath" | "configuredPath" | "selectedModel">,
) => emptyOverview(input, input.binaryPath === null ? "missing" : "error", input.binaryPath, "");

/** A folder change makes the previous account and model list unsafe to reuse. */
export const homeChangedOverview = (
  input: Pick<ProbeOverviewInput, "binaryPath" | "configuredPath" | "selectedModel">,
) => emptyOverview(input, "homeChanged", input.binaryPath, "");

/**
 * No folder to check: an account's changed, or the one ApplyCalm keeps for a named account, which
 * says so first, or the default's is a file, a broken link or gone.
 */
export const noFolderOverview = (
  input: Pick<ProbeOverviewInput, "binaryPath" | "configuredPath" | "selectedModel">,
  account: string | null = null,
  ownFolder = true,
): CodexOverview => {
  if (!ownFolder) return { ...homeChangedOverview(input), accountFolderChanged: true };
  if (account !== null) return homeChangedOverview(input);
  const overview = unavailableOverview(input);
  return overview.state === "error" ? { ...overview, folderUnusable: true } : overview;
};

type LoginEnv = Readonly<Record<string, string>> & { readonly CODEX_HOME: string };

interface SignInSteps {
  readonly sessions: CodexSessions;
  readonly signal?: AbortSignal;
  readonly method: CodexLogin["kind"];
  /** Takes back the yes to the account's email and plan, before the home is checked. */
  readonly forget?: () => Promise<unknown>;
  /** Codex's environment in the account's home, or undefined when that home no longer holds. */
  readonly env: () => Promise<LoginEnv | "unavailable" | undefined>;
  readonly changed: () => CodexOverview;
  readonly recheck?: (() => Promise<CodexOverview>) | undefined;
  readonly signIn: (
    env: LoginEnv,
    onKeyRequest: () => void,
  ) => Promise<"signedIn" | "cancelled" | "failed">;
  readonly clearPage?: () => void;
  readonly overview: (home: string) => Promise<CodexOverview>;
}

/** Only the folder checked in Settings may receive the new login (ARCHITECTURE §3.4). */
async function signInAtHome(
  steps: SignInSteps,
  onKeyRequest: () => void,
): Promise<CodexSignInResult> {
  // The save can wait on others, and the home can change meanwhile, so the check comes after it.
  await steps.forget?.();
  const env = await steps.env();
  if (steps.signal?.aborted && env === undefined && steps.recheck)
    return { kind: "checkCancelled", overview: steps.changed() };
  if (steps.signal?.aborted) return { kind: "cancelled" };
  if (env === "unavailable") return { kind: "failed" };
  if (env === undefined) {
    if (!steps.recheck) return { kind: "homeChanged", overview: steps.changed() };
    try {
      const overview = await steps.recheck();
      if (!steps.signal?.aborted) return { kind: "homeChanged", overview };
    } catch (error) {
      if (!steps.signal?.aborted) throw error;
    }
    return { kind: "checkCancelled", overview: steps.changed() };
  }
  const result = await steps.sessions.using(env.CODEX_HOME, () =>
    loginAndCheck(steps, env, onKeyRequest),
  );
  return result ?? { kind: "homeChanged", overview: steps.changed() };
}

async function loginAndCheck(
  steps: SignInSteps,
  env: LoginEnv,
  onKeyRequest: () => void,
): Promise<CodexSignInResult> {
  const outcome = await steps.signIn(env, onKeyRequest);
  steps.clearPage?.();
  if (outcome !== "signedIn") return { kind: outcome };
  const overview = await steps.overview(env.CODEX_HOME);
  if (overview.state === "homeChanged")
    return steps.method === "apiKey"
      ? { kind: "homeChanged", overview, keyMayBill: true }
      : { kind: "homeChanged", overview };
  // A successful login request can still leave the old account in this home.
  if (!overview.signedIn || overview.accountKind !== steps.method) return { kind: "failed" };
  return { kind: "signedIn", overview };
}

export async function checkedSignIn(steps: SignInSteps): Promise<CodexSignInResult> {
  let requested = false;
  // Neither a filesystem error nor a Codex error should expose account details over IPC.
  const result = await signInAtHome(steps, () => {
    requested = true;
  }).catch((): CodexSignInResult => ({ kind: "failed" }));
  if (requested && (result.kind === "failed" || result.kind === "cancelled"))
    return { ...result, keyMayBill: true };
  return result;
}

function inspectHome(
  binaryPath: string,
  cwd: string,
  input: ProbeOverviewInput,
  onAccount: (kind: string | null) => void,
) {
  return Effect.scoped(
    Effect.gen(function* () {
      if (input.homeStillMatches && !(yield* Effect.tryPromise(input.homeStillMatches)))
        return undefined;
      const transport = yield* startCodex({
        program: binaryPath,
        args: probeLaunchArguments(input.args),
        cwd,
        env: input.env,
      });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      const info = yield* inspectCodex(client, cwd, onAccount, {
        expectedHome: input.expectedHome,
        details: input.details,
      });
      if (!info.signedIn) return { ...info, runnable: [] };
      if (input.homeStillMatches && !(yield* Effect.tryPromise(input.homeStillMatches)))
        return undefined;
      const bundled = yield* bundledCatalog(binaryPath, cwd, input.env);
      return { ...info, runnable: runnableModels(info.models, bundled) };
    }),
  ).pipe(Effect.timeoutOption(PROBE_TIMEOUT_MS));
}

// Remove can cancel the account's own check. A check through the default login belongs to another row.
export function checkAccount(
  sessions: CodexSessions,
  home: string,
  account: string | null,
  input: ProbeOverviewInput,
) {
  const stop = account === null ? undefined : new AbortController();
  // A missing default folder holds no sign-in file, so Codex's own answer stands.
  const asked = { ...input, lockedAt: home };
  const read = () => {
    if (!stop) return probeCodexOverview(asked);
    const signal = input.signal ? AbortSignal.any([input.signal, stop.signal]) : stop.signal;
    return probeCodexOverview({ ...asked, signal });
  };
  return sessions.using(home, read, stop);
}

/** Runs a live Codex probe (binary path, version, sign-in status, and models) for Settings. */
export async function probeCodexOverview(input: ProbeOverviewInput): Promise<CodexOverview> {
  const { binaryPath, signal } = input;
  signal?.throwIfAborted();
  if (binaryPath === null) return emptyOverview(input, "missing", null, "");
  const versionRead = await readVersionLine(binaryPath, input.env, signal);
  if (versionRead.kind === "missing") return emptyOverview(input, "missing", null, "");
  if (versionRead.kind === "error") {
    signal?.throwIfAborted();
    const { missingFiles } = versionRead;
    return { ...emptyOverview(input, "error", binaryPath, ""), missingFiles };
  }
  await mkdir(input.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(input.runsDir, "probe-"));
  // A later model lookup can fail or time out after Codex confirmed the account.
  let confirmed: string | null = null;
  try {
    const program = inspectHome(binaryPath, cwd, input, (kind) => {
      if (kind === "apiKey" || kind === "chatgpt") confirmed = kind;
    });
    const outcome = await Effect.runPromise(
      Effect.result(program),
      signal ? { signal } : undefined,
    );
    if (Result.isFailure(outcome) || Option.isNone(outcome.success)) {
      const error = emptyOverview(input, "error", binaryPath, versionRead.version);
      return confirmed === null ? error : { ...error, signedIn: true, accountKind: confirmed };
    }
    const info = outcome.success.value;
    if (!info) return homeChangedOverview(input);
    const overview: CodexOverview = {
      state: info.signedIn ? "ready" : "signedOut",
      binaryPath,
      configuredPath: input.configuredPath,
      version: versionRead.version,
      signedIn: info.signedIn,
      accountKind: info.accountKind,
      selectedModel: input.selectedModel,
      activeModel: chooseActiveModel(input.selectedModel, info.configuredModel, info.models),
      ownModel: chooseActiveModel(null, info.configuredModel, info.models),
      configuredEffort: info.configuredEffort,
      configuredServiceTier: info.configuredServiceTier,
      models: info.runnable,
      checkedAt: new Date().toISOString(),
      missingFiles: false,
      ...(info.details === undefined
        ? {}
        : { details: { email: info.details.email, plan: planOf(info.details.plan) } }),
    };
    // Codex reads no sign-in file in keyring or ephemeral mode, so none is locked then.
    return info.signInInFile === true && input.lockedAt !== undefined
      ? await lockedNamed(overview, input.lockedAt)
      : overview;
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/** How Codex signs in: with ChatGPT in the person's browser, or with an OpenAI API key. */
export type CodexLogin =
  | { readonly kind: "chatgpt"; readonly openBrowser: (url: string) => Promise<void> }
  | {
      readonly kind: "apiKey";
      readonly apiKey: Redacted.Redacted;
      readonly onRequest: () => void;
    };

export interface SignInCodexInput {
  readonly binaryPath: string | null;
  readonly env: LoginEnv;
  readonly args?: readonly string[];
  readonly runsDir: string;
  readonly login: CodexLogin;
  readonly signal: AbortSignal;
}

export async function runCodexSignOut(
  input: Omit<SignInCodexInput, "login">,
  home: string,
): Promise<boolean> {
  const { binaryPath, signal } = input;
  if (binaryPath === null || signal.aborted) return false;
  await mkdir(input.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(input.runsDir, "logout-"));
  try {
    if (signal.aborted) return false;
    const logout = Effect.scoped(
      Effect.gen(function* () {
        const transport = yield* startCodex({
          program: binaryPath,
          args: probeLaunchArguments(input.args),
          cwd,
          env: input.env,
        });
        const client = yield* makeCodexClient(transport, lockedAnswer);
        yield* signOutCodex(client, home);
      }),
    ).pipe(Effect.timeout("30 seconds"));
    return Exit.isSuccess(await Effect.runPromiseExit(logout, { signal }));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/** Runs Codex's own sign-in, in the browser or with a key, and cleans up on cancel or timeout. */
export async function runCodexSignIn(
  input: SignInCodexInput,
): Promise<"signedIn" | "cancelled" | "failed"> {
  if (input.signal.aborted) return "cancelled";
  const { binaryPath } = input;
  if (binaryPath === null) return "failed";
  await mkdir(input.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(input.runsDir, "login-"));
  // A Cancel while the folder was made came before anything listened for it.
  if (input.signal.aborted) {
    await rm(cwd, { recursive: true, force: true });
    return "cancelled";
  }
  let signedIn = false;
  const effect = Effect.scoped(
    Effect.gen(function* () {
      const transport = yield* startCodex({
        program: binaryPath,
        args: probeLaunchArguments(input.args),
        cwd,
        env: input.env,
      });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      const { login } = input;
      const outcome = yield* login.kind === "chatgpt"
        ? startCodexChatGptLogin(client, input.env.CODEX_HOME, login.openBrowser)
        : startCodexApiKeyLogin(client, input.env.CODEX_HOME, login.apiKey, login.onRequest);
      // Codex has saved the account once it answers, so a Cancel while Codex stops comes too late.
      signedIn = outcome.ok;
      return outcome;
    }),
  ).pipe(Effect.timeoutOption(LOGIN_TIMEOUT_MS));
  const fiber = Effect.runFork(effect);
  const onAbort = () => {
    void Effect.runPromise(Fiber.interrupt(fiber));
  };
  input.signal.addEventListener("abort", onAbort, { once: true });
  try {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    if (signedIn) return "signedIn";
    if (input.signal.aborted || (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause))) {
      return "cancelled";
    }
    return "failed";
  } finally {
    input.signal.removeEventListener("abort", onAbort);
    await rm(cwd, { recursive: true, force: true });
  }
}
