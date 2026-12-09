// The feed's line when another agent takes an application over (T3_FEATURES row 68), which names
// the agent before and the agent after, as T3 Code's handoff line does. A change inside one
// account names only what changed, as T3 Code's model switch line does.
import { STANDARD_SPEED } from "@applycalm/harness-bridge/codex/traits";
import type { FeedEvent, JobRun } from "../../shared/job.ts";
import type { AgentPart, AgentWords, FeedItem } from "../preview/model.ts";

type Used = Extract<FeedEvent, { kind: "agentUsed" }>;

const usedIn = (run: JobRun): Used | undefined =>
  run.events.find((event): event is Used => event.kind === "agentUsed");

const wordsOf = ({ accountName, model, effort, serviceTier }: Used): AgentWords => ({
  name: accountName,
  model,
  effort,
  serviceTier,
});

/** The speed as the agent's name shows it, which leaves out Standard as it does Codex's own. */
const speedOf = ({ serviceTier }: Used) => (serviceTier === STANDARD_SPEED ? null : serviceTier);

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
  if (now === undefined || before === undefined) return [];
  const at = new Date(now.at);
  const line = { kind: "tookOver" as const, at, from: wordsOf(before), to: wordsOf(now) };
  // A renamed account is still the same one.
  if (before.account !== now.account) return [line];
  const changed = changedIn(before, now);
  return changed.length === 0 ? [] : [{ ...line, changed }];
}
