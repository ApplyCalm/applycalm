// Read-only Codex status check and non-personal diagnostics text for Settings (PRD §5; §6.6).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseCodexVersion } from "@applycalm/harness-bridge/codex/probe";
import type { CodexStatus } from "../shared/settings-info.ts";
import { isMissing } from "./file-errors.ts";

const runFile = promisify(execFile);
// The words a test version ends in are listed, as any other word could name the person.
const SAFE_VERSION =
  /^\d+\.\d+(?:\.\d+)?(?:-(?:alpha|beta|canary|dev|next|nightly|preview|rc)(?:\.\d+)*)?$/;

/** Runs `codex --version` with a short timeout and returns stdout. */
export async function defaultCodexVersion(
  env: Readonly<Record<string, string>>,
  program = "codex",
): Promise<string> {
  const { stdout } = await runFile(program, ["--version"], { env, timeout: 5000 });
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
  return { kind: "ready", version: parseCodexVersion(printed) };
}

export interface SystemFacts {
  readonly appVersion: string;
  readonly electronVersion: string;
  readonly nodeVersion: string;
  readonly platform: string;
  readonly arch: string;
}

export interface DiagnosticsInput extends SystemFacts {
  readonly codex: CodexStatus;
}

/** `version` when it reads as one. A tool can answer with a path or a sentence in its place. */
export const versionLabel = (version: string): string | undefined =>
  SAFE_VERSION.test(version) ? version : undefined;

function codexLine(codex: CodexStatus): string {
  if (codex.kind === "ready") return `installed (${versionLabel(codex.version) ?? "unrecognized"})`;
  return "not found";
}

/** ApplyCalm's own versions and the system it runs on. */
export const systemLines = (facts: SystemFacts): readonly string[] => [
  `ApplyCalm: ${facts.appVersion}`,
  `Electron: ${facts.electronVersion}`,
  `Node: ${facts.nodeVersion}`,
  `Platform: ${facts.platform} (${facts.arch})`,
];

/** Non-personal environment summary suitable for copying into a bug report (no paths or names). */
export function buildDiagnostics(input: DiagnosticsInput): string {
  return [...systemLines(input), `Codex: ${codexLine(input.codex)}`].join("\n");
}
