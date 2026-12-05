// Read-only Codex version check and non-personal diagnostics text for Settings (PRD §5; §6.6).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PINNED_VERSION } from "@applycalm/harness-bridge/codex/probe";
import type { CodexStatus } from "../shared/settings-info.ts";

const runFile = promisify(execFile);

/** Runs `codex --version` with a short timeout and returns stdout. */
export async function defaultCodexVersion(env: Readonly<Record<string, string>>): Promise<string> {
  const { stdout } = await runFile("codex", ["--version"], { env, timeout: 5000 });
  return stdout;
}

/** Checks whether the detected Codex binary matches ApplyCalm's pinned version without throwing. */
export async function readCodexStatus(readVersion: () => Promise<string>): Promise<CodexStatus> {
  let printed: string;
  try {
    printed = await readVersion();
  } catch {
    return { kind: "missing", expected: PINNED_VERSION };
  }
  const found = printed.trim();
  if (found === `codex-cli ${PINNED_VERSION}`) {
    return { kind: "ready", version: PINNED_VERSION };
  }
  return { kind: "wrongVersion", found, expected: PINNED_VERSION };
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
  if (codex.kind === "ready") return `ready (${codex.version})`;
  if (codex.kind === "wrongVersion")
    return `wrong version (${codex.found}, expected ${codex.expected})`;
  return `not found (expected ${codex.expected})`;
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
