// Checks each provider's tool, and installs a missing one through its vendor's own script.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type PiSetup, withoutPiKeys } from "@applycalm/harness-bridge/pi/harness";
import type { ProviderId, ProviderInstallResult, ProviderOverview } from "../shared/providers.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { ProviderEntry } from "./provider-catalog.ts";
import {
  findTool,
  hasDesktopApp,
  piInstallation,
  readToolVersion,
  type SearchRoots,
} from "./provider-find.ts";

const INSTALL_TIMEOUT_MS = 5 * 60_000;
const SYSTEM_DIRS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"];

/** The vendor's install script for this system, or null when the vendor has none. */
export function installScriptFor(entry: ProviderEntry, platform: NodeJS.Platform): string | null {
  if (entry.install === null) return null;
  return platform === "win32" ? entry.install.windows : entry.install.posix;
}

// Pi 1.10.0 reads global settings before it handles --version.
async function piVersion(pi: PiSetup) {
  const home = await mkdtemp(join(tmpdir(), "applycalm-pi-"));
  try {
    const env = { PATH: pi.path, PI_OFFLINE: "1", HOME: home, USERPROFILE: home };
    return await readToolVersion(pi.program, env, pi.cli, home);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

// Keep custom Codex credentials out of other tools. T3 sets MISE_OFFLINE so a version
// check cannot make mise download a missing tool.
function versionEnv(entry: ProviderEntry, env: Readonly<Record<string, string>>) {
  if (entry.id === "codex") return withoutPiKeys(env);
  const paths = Object.entries(env).filter(
    ([name]) =>
      /^(PATH|HOME|TEMP|TMP|TMPDIR|LANG|ASDF_DATA_DIR|VOLTA_HOME|XDG_(DATA|CONFIG|CACHE)_HOME|MISE_(CONFIG|DATA)_DIR)$/iu.test(
        name,
      ) ||
      /^(USERPROFILE|SYSTEMROOT|APPDATA|LOCALAPPDATA|PATHEXT|COMSPEC|WINDIR|HOMEDRIVE|HOMEPATH|PROGRAMDATA|PROGRAMFILES)$/iu.test(
        name,
      ),
  );
  return { ...Object.fromEntries(paths), MISE_OFFLINE: "1" };
}

/** Finds provider `entry`'s tool and reads its version. Codex takes the path the person set. */
export async function checkProvider(
  entry: ProviderEntry,
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
  configured: string | null,
): Promise<ProviderOverview> {
  const found = findTool(entry, roots, configured);
  const known = {
    id: entry.id,
    desktopApp: hasDesktopApp(entry, roots),
    installable: installScriptFor(entry, roots.platform) !== null,
  };
  if (found === null) {
    return { ...known, state: "missing", version: "", binaryPath: null, foundIn: null };
  }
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
  const read = pi ? await piVersion(pi) : await readToolVersion(found.path, versionEnv(entry, env));
  if (read.kind === "missing") {
    return { ...known, state: "missing", version: "", binaryPath: null, foundIn: null };
  }
  return {
    ...known,
    state: read.kind === "ok" ? "found" : "error",
    version: read.kind === "ok" ? read.version : "",
    binaryPath: found.path,
    foundIn: found.foundIn,
  };
}

/** The script's environment: its home is the one ApplyCalm searches, and its PATH has the system's tools. */
function scriptEnv(
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
): Record<string, string> {
  if (roots.platform === "win32") return { ...env, USERPROFILE: roots.home };
  const dirs = [...roots.pathDirs, ...SYSTEM_DIRS.filter((dir) => !roots.pathDirs.includes(dir))];
  return { ...env, HOME: roots.home, PATH: dirs.join(":") };
}

/** Ends a script and every program it started, which share its process group on a Mac and Linux. */
function stopScript(child: ChildProcess, platform: NodeJS.Platform): void {
  if (platform === "win32" || child.pid === undefined) {
    child.kill();
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    // The group is gone once every program in it has ended.
    if (code === "ESRCH") return;
    // A Mac answers EPERM for a group whose script has ended but is not yet reaped.
    if (code === "EPERM") {
      child.kill("SIGKILL");
      return;
    }
    throw error;
  }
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
    const stop = () => stopScript(child, script.platform);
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
  const script = installScriptFor(entry, roots.platform);
  if (script === null) return { kind: "failed" };
  const { platform } = roots;
  const run =
    platform === "win32"
      ? {
          command: "powershell.exe",
          args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
        }
      : { command: "/bin/sh", args: ["-c", script] };
  const ended = await runScript(
    { ...run, env: scriptEnv(roots, withoutPiKeys(env)), platform },
    signal,
  );
  if (!ended) return { kind: "failed" };
  const overview = await checkProvider(entry, roots, env, null);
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
