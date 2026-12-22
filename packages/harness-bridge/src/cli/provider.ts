// The providers whose own installed command line tool ApplyCalm starts for each turn, as T3 Code does.
import { Data } from "effect";
import type { HarnessTurn, SearchTurn } from "../harness.ts";

export const cliProviders = ["claude", "antigravity", "grok", "kiro"] as const;
export type CliProvider = (typeof cliProviders)[number];

/** The tool found on this computer, and the variables it needs to find its own sign-in. */
export interface CliSetup {
  readonly program: string;
  readonly env: Readonly<Record<string, string>>;
}

export interface CliModel {
  readonly id: string;
  readonly name: string;
}

export class CliFailure extends Data.TaggedError("CliFailure")<{
  readonly provider: CliProvider;
  readonly step: string;
}> {}

export type CliTurn = HarnessTurn | SearchTurn;

/** Whether ApplyCalm can have the provider search the web for a job named in words. */
export const cliSearches = (provider: CliProvider) => provider === "claude";

const reads = new Set<string>(cliProviders);
export const isCliProvider = (value: string): value is CliProvider => reads.has(value);

/** `claude/opus` names the provider and the model its tool takes. */
export function cliModelOf(id: string) {
  const at = id.indexOf("/");
  const provider = id.slice(0, Math.max(at, 0));
  const model = id.slice(at + 1);
  return isCliProvider(provider) && model !== "" ? { provider, model } : undefined;
}

/** The turn's instructions, with those for a summary, which the tool writes under the same prompt. */
export const instructions = (turn: CliTurn): string =>
  turn.compactPrompt
    ? [
        turn.prompt,
        "Only when summarizing the conversation for context compaction:",
        turn.compactPrompt,
      ].join("\n")
    : turn.prompt;

const KEPT = ["PATH", "HOME", "USER", "LANG", "TMPDIR", "USERPROFILE", "APPDATA", "LOCALAPPDATA"];

/** The few variables a tool starts with, so no key or setting of the person's shell reaches it. */
export const cliEnv = (
  env: Readonly<Record<string, string>>,
  extra: readonly string[] = [],
): Record<string, string> =>
  Object.fromEntries(
    [...KEPT, "SystemRoot", ...extra].flatMap((name) => {
      const value = env[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );
