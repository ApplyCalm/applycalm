// Checks each provider's tool, and installs a missing one through its vendor's own script.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ProviderInstallResult, ProviderOverview } from "../shared/providers.ts";
import type { ProviderEntry } from "./provider-catalog.ts";
import { findTool, hasDesktopApp, readToolVersion, type SearchRoots } from "./provider-find.ts";

const runFile = promisify(execFile);
const INSTALL_TIMEOUT_MS = 5 * 60_000;
const SYSTEM_DIRS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"];

/** The vendor's install script for this system, or null when the vendor has none. */
export function installScriptFor(entry: ProviderEntry, platform: NodeJS.Platform): string | null {
  if (entry.install === null) return null;
  return platform === "win32" ? entry.install.windows : entry.install.posix;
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
  const read = await readToolVersion(found.path, env);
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

/**
 * Runs the vendor's install script, then looks for the tool again. A script piped from curl ends
 * with the shell's exit code even when the download failed, so only a tool that answers counts.
 */
export async function installProvider(
  entry: ProviderEntry,
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
): Promise<ProviderInstallResult> {
  const script = installScriptFor(entry, roots.platform);
  if (script === null) return { kind: "failed" };
  const options = { env: scriptEnv(roots, env), timeout: INSTALL_TIMEOUT_MS };
  try {
    if (roots.platform === "win32") {
      const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script];
      await runFile("powershell.exe", args, options);
    } else {
      await runFile("/bin/sh", ["-c", script], options);
    }
  } catch {
    return { kind: "failed" };
  }
  const overview = await checkProvider(entry, roots, env, null);
  return overview.state === "found" ? { kind: "installed", overview } : { kind: "failed" };
}
