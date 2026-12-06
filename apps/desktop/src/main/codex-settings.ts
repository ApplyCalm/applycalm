// Live Codex probe, binary resolution, managed local install, and native browser sign-in for Settings.
import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { makeCodexClient } from "@applycalm/harness-bridge/codex/client";
import { lockedAnswer, probeLaunchArguments } from "@applycalm/harness-bridge/codex/lockdown";
import { startCodex } from "@applycalm/harness-bridge/codex/process";
import {
  type CodexModelOption,
  inspectCodex,
  parseCodexVersion,
  startCodexChatGptLogin,
} from "@applycalm/harness-bridge/codex/probe";
import { Cause, Effect, Exit, Fiber, Option, Result } from "effect";
import type { CodexOverview } from "../shared/settings-info.ts";
import { isMissing } from "./file-errors.ts";
import { keepPrivate } from "./private-folder.ts";

const runFile = promisify(execFile);
const PROBE_TIMEOUT_MS = 15_000;
const LOGIN_TIMEOUT_MS = 5 * 60_000;
const INSTALL_TIMEOUT_MS = 180_000;

/** Official OpenAI Codex CLI install guide used when npm is not available on PATH. */
export const CODEX_INSTALL_GUIDE_URL = "https://developers.openai.com/codex/cli";

function isExecutableFile(candidate: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(candidate).isFile()) return false;
    accessSync(candidate, platform === "win32" ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Resolves an explicit binary path or looks up `program` on `env.PATH`. */
export function resolveExecutable(
  program: string,
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform = process.platform,
): string | null {
  const trimmed = program.trim();
  if (trimmed === "") return null;
  if (trimmed.includes("/") || trimmed.includes("\\")) {
    return isExecutableFile(trimmed, platform) ? trimmed : null;
  }
  const sep = platform === "win32" ? ";" : delimiter;
  const names = platform === "win32" ? [`${trimmed}.cmd`, `${trimmed}.exe`, trimmed] : [trimmed];
  for (const dir of (env["PATH"] ?? "").split(sep)) {
    if (dir === "") continue;
    for (const name of names) {
      const candidate = join(dir, name);
      if (isExecutableFile(candidate, platform)) return candidate;
    }
  }
  return null;
}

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

export interface ProbeOverviewInput {
  readonly program: string;
  readonly configuredPath: string | null;
  readonly selectedModel: string | null;
  readonly env: Readonly<Record<string, string>>;
  readonly runsDir: string;
}

function emptyOverview(
  input: ProbeOverviewInput,
  state: "missing" | "error",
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
    models: [],
    checkedAt: new Date().toISOString(),
  };
}

async function readVersionLine(
  binaryPath: string,
  env: Readonly<Record<string, string>>,
): Promise<
  { readonly kind: "ok"; readonly version: string } | { readonly kind: "missing" | "error" }
> {
  try {
    const { stdout } = await runFile(binaryPath, ["--version"], { env, timeout: 5000 });
    return { kind: "ok", version: parseCodexVersion(stdout) };
  } catch (error) {
    return { kind: isMissing(error) ? "missing" : "error" };
  }
}

/** Runs a live Codex probe (binary path, version, sign-in status, and models) for Settings. */
export async function probeCodexOverview(input: ProbeOverviewInput): Promise<CodexOverview> {
  const binaryPath = resolveExecutable(input.program, input.env);
  if (binaryPath === null) return emptyOverview(input, "missing", null, "");
  const versionRead = await readVersionLine(binaryPath, input.env);
  if (versionRead.kind !== "ok") {
    return emptyOverview(
      input,
      versionRead.kind,
      versionRead.kind === "missing" ? null : binaryPath,
      "",
    );
  }
  await mkdir(input.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(input.runsDir, "probe-"));
  try {
    const program = Effect.scoped(
      Effect.gen(function* () {
        const transport = yield* startCodex({
          program: binaryPath,
          args: probeLaunchArguments(),
          cwd,
          env: input.env,
        });
        const client = yield* makeCodexClient(transport, lockedAnswer);
        return yield* inspectCodex(client, cwd);
      }),
    ).pipe(Effect.timeoutOption(PROBE_TIMEOUT_MS));
    const outcome = await Effect.runPromise(Effect.result(program));
    if (Result.isFailure(outcome) || Option.isNone(outcome.success)) {
      return emptyOverview(input, "error", binaryPath, versionRead.version);
    }
    const info = outcome.success.value;
    return {
      state: info.signedIn ? "ready" : "signedOut",
      binaryPath,
      configuredPath: input.configuredPath,
      version: versionRead.version,
      signedIn: info.signedIn,
      accountKind: info.accountKind,
      selectedModel: input.selectedModel,
      activeModel: chooseActiveModel(input.selectedModel, info.configuredModel, info.models),
      models: info.models,
      checkedAt: new Date().toISOString(),
    };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export type ManagedInstallOutcome =
  | { readonly kind: "installed"; readonly binaryPath: string }
  | { readonly kind: "manual"; readonly url: string }
  | { readonly kind: "failed" };

/** Installs `@openai/codex` locally under `userData/tools/codex` when `npm` is available. */
export async function installManagedCodex(options: {
  readonly userData: string;
  readonly env: Readonly<Record<string, string>>;
  readonly platform?: NodeJS.Platform;
}): Promise<ManagedInstallOutcome> {
  const platform = options.platform ?? process.platform;
  const npmPath = resolveExecutable("npm", options.env, platform);
  if (npmPath === null) return { kind: "manual", url: CODEX_INSTALL_GUIDE_URL };
  const toolsDir = join(options.userData, "tools", "codex");
  keepPrivate(toolsDir);
  try {
    await runFile(
      npmPath,
      ["install", "--no-audit", "--no-fund", "--prefix", toolsDir, "@openai/codex"],
      { env: options.env, timeout: INSTALL_TIMEOUT_MS },
    );
  } catch {
    return { kind: "failed" };
  }
  const binName = platform === "win32" ? "codex.cmd" : "codex";
  const binaryPath = join(toolsDir, "node_modules", ".bin", binName);
  return isExecutableFile(binaryPath, platform)
    ? { kind: "installed", binaryPath }
    : { kind: "failed" };
}

export interface SignInCodexInput {
  readonly program: string;
  readonly env: Readonly<Record<string, string>>;
  readonly runsDir: string;
  readonly openBrowser: (url: string) => Promise<void>;
  readonly signal: AbortSignal;
}

/** Runs Codex's native ChatGPT browser sign-in flow and cleans up on cancel or timeout. */
export async function runCodexSignIn(
  input: SignInCodexInput,
): Promise<"signedIn" | "cancelled" | "failed"> {
  if (input.signal.aborted) return "cancelled";
  const binaryPath = resolveExecutable(input.program, input.env);
  if (binaryPath === null) return "failed";
  await mkdir(input.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(input.runsDir, "login-"));
  const effect = Effect.scoped(
    Effect.gen(function* () {
      const transport = yield* startCodex({
        program: binaryPath,
        args: probeLaunchArguments(),
        cwd,
        env: input.env,
      });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      return yield* startCodexChatGptLogin(client, input.openBrowser);
    }),
  ).pipe(Effect.timeoutOption(LOGIN_TIMEOUT_MS));
  const fiber = Effect.runFork(effect);
  const onAbort = () => {
    void Effect.runPromise(Fiber.interrupt(fiber));
  };
  input.signal.addEventListener("abort", onAbort, { once: true });
  try {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    if (input.signal.aborted || (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause))) {
      return "cancelled";
    }
    if (Exit.isSuccess(exit) && Option.isSome(exit.value) && exit.value.value.ok) {
      return "signedIn";
    }
    return "failed";
  } finally {
    input.signal.removeEventListener("abort", onAbort);
    await rm(cwd, { recursive: true, force: true });
  }
}
