// The providers whose own installed command line tool ApplyCalm starts for each turn, as T3 Code does.
import { Data } from "effect";
import type { HarnessTurn, ListedModel, SearchTurn } from "../harness.ts";
import type { Typed } from "../typed.ts";
import type { Limit } from "../usage-limits.ts";

export const cliProviders = ["claude", "antigravity", "grok", "kiro"] as const;
export type CliProvider = (typeof cliProviders)[number];

/** The tool found on this computer, and the variables it needs to find its own sign-in. */
export interface CliSetup {
  readonly program: string;
  readonly env: Readonly<Record<string, string>>;
  /** What the person typed for this tool, which wins over the lockdown (ARCHITECTURE §3.3). */
  readonly typed?: Typed;
  /** The turn runs with the person's own tools, servers and settings, and asks them before it acts. */
  readonly ownSetup?: boolean;
}

export type CliModel = ListedModel;

/** The model a turn runs, as the tool names it, and its reasoning level when the person chose one. */
export interface CliPick {
  readonly model: string;
  readonly effort?: string | undefined;
}

/** Whether `models` lists the picked model with the picked level. No level needs no check. */
export const takesEffort = (models: readonly CliModel[], { model, effort }: CliPick) =>
  effort === undefined ||
  models.some(({ id, reasoningEfforts = [] }) => id === model && reasoningEfforts.includes(effort));

export class CliFailure extends Data.TaggedError("CliFailure")<{
  readonly provider: CliProvider;
  readonly step: string;
  /** The person's usage limit, when that is what ended the turn. */
  readonly limit?: Limit;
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

/**
 * The turn as a tool gets it whose place for instructions the person's own arguments take, so the
 * task starts with them.
 */
export const withInstructions = <Turn extends CliTurn>(turn: Turn): Turn => ({
  ...turn,
  task: `${instructions(turn)}\n\n${turn.task}`,
});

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
