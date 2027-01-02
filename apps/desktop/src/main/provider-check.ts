// Checks each provider's tool, and installs a missing one through its vendor's own script.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTreeSync } from "@applycalm/core/private-file";
import { type PiSetup, withoutPiKeys } from "@applycalm/harness-bridge/pi/harness";
import { type Typed, withVariables } from "@applycalm/harness-bridge/typed";
import type { ProviderId, ProviderInstallResult, ProviderOverview } from "../shared/providers.ts";
import { scriptEnv, toolPaths } from "./provider-install-env.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { ToolReading } from "./own-tools.ts";
import { endGroup } from "./program-group.ts";
import type { ProviderEntry } from "./provider-catalog.ts";
import {
  type Found,
  findTool,
  hasDesktopApp,
  piInstallation,
  readToolVersion,
  type SearchRoots,
  type VersionRead,
} from "./provider-find.ts";
import { SecretUnreadable } from "./tool-secrets.ts";
import { powershell } from "./windows-tools.ts";

const INSTALL_TIMEOUT_MS = 5 * 60_000;

/** The vendor's install script for this system, or null when the vendor has none. */
export function installScriptFor(entry: ProviderEntry, platform: NodeJS.Platform): string | null {
  if (entry.install === null) return null;
  return platform === "win32" ? entry.install.windows : entry.install.posix;
}

/**
 * The words that have PowerShell run `script`, or in a test build the file `standIn` in its place
 * (provider-find.ts). A path in the text itself could end its quotes, as PowerShell takes curly ones
 * for plain ones.
 */
export const powershellWords = (script: string, standIn: string | undefined): readonly string[] => [
  "-NoProfile",
  "-ExecutionPolicy",
  "Bypass",
  ...(standIn === undefined ? ["-Command", script] : ["-File", standIn]),
];

// Pi 1.10.0 reads global settings before it handles --version.
async function piVersion(pi: PiSetup, variables: Typed["variables"]) {
  const home = mkdtempSync(join(tmpdir(), "applycalm-pi-"));
  const stop = new AbortController();
  const drop = () => removeTreeSync(home, 6);
  // A quit doesn't wait for the answer, and Windows keeps the folder of a program that runs.
  const quits = () => {
    stop.abort();
    drop();
  };
  process.once("exit", quits);
  try {
    const ours = { PATH: pi.path, PI_OFFLINE: "1", HOME: home, USERPROFILE: home };
    const env = withVariables(ours, variables);
    return await readToolVersion(pi.program, env, { cli: pi.cli, cwd: home, signal: stop.signal });
  } finally {
    process.off("exit", quits);
    drop();
  }
}

// Ordinary Codex probes use the configured environment. Installation supplies
// only tool settings and sets MISE_OFFLINE so mise won't fetch a missing tool.
function versionEnv(
  entry: ProviderEntry,
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform,
) {
  if (entry.id === "codex") return withoutPiKeys(env);
  return { ...toolPaths(env, platform), MISE_OFFLINE: "1" };
}

/** What the person set for a tool. Reading its variables can throw `SecretUnreadable`. */
export interface OwnTool {
  readonly path: string | null;
  readonly variables: () => Typed["variables"];
}
const NOTHING_SET: OwnTool = { path: null, variables: () => ({}) };

/** Provider `id`'s tool as it is saved now, with the folder the person set for it. */
export const savedTool = (
  tools: Pick<ToolReading, "path" | "variables">,
  id: ProviderId,
): OwnTool => ({ path: tools.path(id), variables: () => tools.variables(id) });

interface Checked {
  readonly entry: ProviderEntry;
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string>>;
}

/** The version `found` prints when it starts with what the person set. */
async function versionOf(
  { entry, platform, env }: Checked,
  found: Found,
  pi: PiSetup | undefined,
  own: OwnTool,
): Promise<VersionRead> {
  try {
    const variables = own.variables();
    if (pi) return await piVersion(pi, variables);
    const start = withVariables(versionEnv(entry, env, platform), variables, platform);
    return await readToolVersion(found.path, start);
  } catch (error) {
    // The page says which value it is. No start of the tool gets past it either.
    if (error instanceof SecretUnreadable) return { kind: "error" };
    throw error;
  }
}

/** Finds provider `entry`'s tool, at the path the person set if any, and reads its version. */
export async function checkProvider(
  entry: ProviderEntry,
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
  set: OwnTool | null,
): Promise<ProviderOverview> {
  const own = set ?? NOTHING_SET;
  const found = findTool(entry, roots, own.path);
  const known = {
    id: entry.id,
    desktopApp: hasDesktopApp(entry, roots),
    installable: installScriptFor(entry, roots.platform) !== null,
  };
  // It names the file the person set, so the page knows which one is not there.
  const path = own.path?.trim() || null;
  const where = { binaryPath: path, foundIn: path === null ? null : ("configured" as const) };
  const missing = { ...known, state: "missing" as const, version: "", ...where };
  if (found === null) return missing;
  const pi = entry.id === "pi" ? piInstallation(entry, roots, found) : undefined;
  if (entry.id === "pi" && !pi) {
    return {
      ...known,
      state: "error",
      version: "",
      binaryPath: found.path,
      foundIn: found.foundIn,
    };
  }
  const read = await versionOf({ entry, platform: roots.platform, env }, found, pi, own);
  if (read.kind === "missing") return missing;
  return {
    ...known,
    state: read.kind === "ok" ? "found" : "error",
    version: read.kind === "ok" ? read.version : "",
    binaryPath: found.path,
    foundIn: found.foundIn,
  };
}

interface Script {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly platform: NodeJS.Platform;
}

/**
 * Runs a script and answers whether it ended well. A stop or the time limit ends it at once. A
 * script that ended well before a stop reached it still did its work, so it counts.
 */
function runScript(script: Script, signal: AbortSignal): Promise<boolean> {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(INSTALL_TIMEOUT_MS)]);
  if (limit.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    // A group of its own, so a stop also reaches the curl and the shell that its pipe started.
    const child = spawn(script.command, script.args, {
      env: script.env,
      stdio: "ignore",
      detached: script.platform !== "win32",
    });
    const stop = () => endGroup(child, script);
    limit.addEventListener("abort", stop, { once: true });
    const end = (ok: boolean) => {
      limit.removeEventListener("abort", stop);
      resolve(ok);
    };
    child.once("error", () => end(false));
    child.once("exit", (code) => end(code === 0));
  });
}

/**
 * Runs the vendor's install script, then looks for the tool again. A script piped from curl ends
 * with the shell's exit code even when the download failed, so only a tool that answers counts.
 */
export async function installProvider(
  entry: ProviderEntry,
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
  signal: AbortSignal,
): Promise<ProviderInstallResult> {
  const { platform } = roots;
  const script = installScriptFor(entry, platform);
  if (script === null) return { kind: "failed" };
  const run =
    platform === "win32"
      ? { command: powershell(env), args: powershellWords(script, roots.installStandIn) }
      : { command: "/bin/sh", args: ["-c", script] };
  const setup = scriptEnv(entry.id, roots, env);
  if (!setup) return { kind: "failed" };
  const ended = await runScript({ ...run, env: setup, platform }, signal);
  if (!ended) return { kind: "failed" };
  const verify = { ...toolPaths(setup, platform), MISE_OFFLINE: "1" };
  const overview = await checkProvider(entry, roots, verify, null);
  return overview.state === "found" ? { kind: "installed", overview } : { kind: "failed" };
}

/** The installs Settings starts, and the Cancel of each, as T3 Code's "Cancel installation". */
export interface ProviderInstalls {
  /** Installs `entry`. A press while its install is queued or running, not cancelled, joins that run. */
  readonly install: (entry: ProviderEntry) => Promise<ProviderInstallResult>;
  /** Ends provider `id`'s install, queued or running, which then answers cancelled. */
  readonly cancel: (id: ProviderId) => void;
}

const CANCELLED: ProviderInstallResult = { kind: "cancelled" };

interface Asked {
  readonly answer: Promise<ProviderInstallResult>;
  readonly stop: AbortController;
}

/** Answers cancelled once `stop` ends an install whose turn has not come, and never otherwise. */
function cancelledInQueue(stop: AbortSignal, started: () => boolean) {
  return new Promise<ProviderInstallResult>((resolve) => {
    stop.addEventListener("abort", () => started() || resolve(CANCELLED), { once: true });
  });
}

/**
 * Installs one provider at a time. An Install of a provider already queued or running gets that
 * run's answer, so a second press, or a page opened again, never runs the script twice. A closed
 * window, through `signal`, or the time limit ends an install as failed, and only a Cancel as cancelled.
 */
export function providerInstalls(
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
  signal: AbortSignal,
): ProviderInstalls {
  const queue = oneAtATime();
  const asked = new Map<ProviderId, Asked>();
  const install = (entry: ProviderEntry) => {
    const running = asked.get(entry.id);
    if (running !== undefined) return running.answer;
    const stop = new AbortController();
    let started = false;
    const turn = queue.inTurn(async () => {
      started = true;
      const ended = AbortSignal.any([signal, stop.signal]);
      const result = await installProvider(entry, roots, env, ended);
      // A script the Cancel ended fails. A tool already in place still answers installed.
      return result.kind === "failed" && stop.signal.aborted ? CANCELLED : result;
    });
    const run: Asked = {
      stop,
      answer: Promise.race([turn, cancelledInQueue(stop.signal, () => started)]),
    };
    asked.set(entry.id, run);
    // A new Install after a Cancel is a run of its own, which this one's end must not forget.
    return run.answer.finally(() => asked.get(entry.id) === run && asked.delete(entry.id));
  };
  const cancel = (id: ProviderId) => {
    const run = asked.get(id);
    // An Install after the Cancel runs anew, even before the cancelled run has answered.
    asked.delete(id);
    run?.stop.abort();
  };
  return { install, cancel };
}
