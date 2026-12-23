// The feed's line when another agent takes an application over (T3_FEATURES row 68), which names
// the agent before and the agent after, as T3 Code's handoff line does. A change inside one
// account names only what changed, as T3 Code's model switch line does.
import { STANDARD_SPEED } from "@applycalm/harness-bridge/codex/traits";
import { type CliProvider, cliSearches } from "@applycalm/harness-bridge/cli/provider";
import type { AgentUsed } from "@applycalm/core/run-events";
import type { FeedEvent, JobRun } from "../../shared/job.ts";
import { sourceOf } from "./pending-picks.ts";
import type { AgentPart, AgentWords, FeedItem } from "../preview/model.ts";

type Used = Extract<FeedEvent, { kind: "agentUsed" }>;

/** Whether the agent works only from a job link, as it can't search for a job named in words. */
export const linkOnly = ({ pi, cli }: { pi?: true; cli?: CliProvider | undefined }): boolean =>
  pi === true || (cli !== undefined && !cliSearches(cli));

export const usedIn = (run: JobRun): Used | undefined =>
  run.events.find((event): event is Used => event.kind === "agentUsed");

/** What an end in the feed says of the agent that ran `run`. */
export function ranWith(run: JobRun) {
  const used = usedIn(run);
  return { ranPi: used?.pi === true, ranCli: used?.cli, ranAccount: used?.account ?? null };
}

/** The agent a run names, by the parts its name shows. */
export const wordsOf = ({
  pi,
  openCode,
  cli,
  accountName,
  model,
  effort,
  serviceTier,
}: Omit<AgentUsed, "account">): AgentWords => ({
  ...(pi ? { pi } : {}),
  ...(openCode ? { openCode } : {}),
  ...(cli ? { cli } : {}),
  name: accountName,
  model,
  effort,
  serviceTier,
});

/**
 * ApplyCalm's word for an id of Codex's. Codex chooses the id, so only a word the list itself
 * holds is read, and never what every object answers to, such as `constructor`.
 */
export const wordOf = (
  words: Readonly<Partial<Record<string, string>>>,
  id: string,
): string | undefined => (Object.hasOwn(words, id) ? words[id] : undefined);

/**
 * The speed as the agent's name shows it, which leaves out Standard as it does Codex's own.
 * An older catalog's `fast` is the Fast tier, `priority`, and reads as it does.
 */
const speedOf = ({ serviceTier }: Used) => {
  if (serviceTier === STANDARD_SPEED) return null;
  return serviceTier === "fast" ? "priority" : serviceTier;
};

/** The parts two runs of one account differ in. */
const changedIn = (one: Used, other: Used): AgentPart[] => [
  ...(one.model === other.model ? [] : ["model" as const]),
  ...(one.effort === other.effort ? [] : ["effort" as const]),
  ...(speedOf(one) === speedOf(other) ? [] : ["speed" as const]),
];

/** A part of one side of a change, by Codex's id for it, or what Codex chooses itself. */
export type SidePart = { readonly part: AgentPart; readonly id: string } | "default";

const partOf = (agent: AgentWords, part: AgentPart): SidePart => {
  if (part === "speed") return { part, id: agent.serviceTier ?? STANDARD_SPEED };
  const id = part === "model" ? agent.model : agent.effort;
  return id === null ? "default" : { part, id };
};

/**
 * One side of a change inside an account: each part that changed. A model and an effort Codex
 * chooses itself read as one default, and Standard is a speed with a name.
 */
export function sideOf(agent: AgentWords, changed: readonly AgentPart[]): SidePart[] {
  const parts = changed.map((part) => partOf(agent, part));
  return parts.filter((part, index) => part !== "default" || parts.indexOf(part) === index);
}

/**
 * The line before run `index`, when it used another agent than the latest run before it that
 * named one. A run kept before runs named their agent says nothing.
 */
export function tookOverLine(runs: readonly JobRun[], index: number): FeedItem[] {
  const run = runs[index];
  const now = run === undefined ? undefined : usedIn(run);
  const before = runs
    .slice(0, index)
    .map(usedIn)
    .findLast((used) => used !== undefined);
  if (run === undefined || now === undefined || before === undefined) return [];
  // The line stands over its run, so it reads the run's start and never a minute after it.
  const at = new Date(run.startedAt);
  const line = { kind: "tookOver" as const, at, from: wordsOf(before), to: wordsOf(now) };
  // A renamed account is still the same one.
  if (sourceOf(before) !== sourceOf(now)) return [line];
  const changed = changedIn(before, now);
  return changed.length === 0 ? [] : [{ ...line, changed }];
}
