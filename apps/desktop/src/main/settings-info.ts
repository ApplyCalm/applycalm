// Read-only Codex status check and non-personal diagnostics text for Settings (PRD §5; §6.6).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseCodexVersion } from "@applycalm/harness-bridge/codex/probe";
import type { CodexStatus } from "../shared/settings-info.ts";
import { isMissing } from "./file-errors.ts";

const runFile = promisify(execFile);
const SAFE_VERSION = /^[\w.+-]+$/;

/** Runs `codex --version` with a short timeout and returns stdout. */
export async function defaultCodexVersion(env: Readonly<Record<string, string>>): Promise<string> {
  const { stdout } = await runFile("codex", ["--version"], { env, timeout: 5000 });
  return stdout;
}

/**
 * Checks whether the Codex binary runs and reads its reported version (any version is accepted).
 * Only ENOENT reports `missing`; timeouts, permission errors, and crashes rise to the caller.
 */
export async function readCodexStatus(readVersion: () => Promise<string>): Promise<CodexStatus> {
  let printed: string;
  try {
    printed = await readVersion();
  } catch (error) {
    if (isMissing(error)) return { kind: "missing" };
    throw error;
  }
  const version = parseCodexVersion(printed);
  return { kind: "ready", version: version === "" ? "unknown" : version };
}

export interface DiagnosticsInput {
  readonly appVersion: string;
  readonly electronVersion: string;
  readonly nodeVersion: string;
  readonly platform: string;
  readonly arch: string;
  readonly codex: CodexStatus;
}

function codexLine(codex: CodexStatus): string {
  if (codex.kind === "ready") {
    const label = SAFE_VERSION.test(codex.version) ? codex.version : "unrecognized";
    return `installed (${label})`;
  }
  return "not found";
}

/** Non-personal environment summary suitable for copying into a bug report (no paths or names). */
export function buildDiagnostics(input: DiagnosticsInput): string {
  return [
    `ApplyCalm: ${input.appVersion}`,
    `Electron: ${input.electronVersion}`,
    `Node: ${input.nodeVersion}`,
    `Platform: ${input.platform} (${input.arch})`,
    `Codex: ${codexLine(input.codex)}`,
  ].join("\n");
}
