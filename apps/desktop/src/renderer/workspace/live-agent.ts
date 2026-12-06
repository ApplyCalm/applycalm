// The feed's line when another agent takes an application over (T3_FEATURES row 68), which names
// the agent before and the agent after, as T3 Code's handoff line does.
import { STANDARD_SPEED } from "@applycalm/harness-bridge/codex/traits";
import type { FeedEvent, JobRun } from "../../shared/job.ts";
import type { AgentWords, FeedItem } from "../preview/model.ts";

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

/** Whether two runs used one agent. A renamed account is still the same one. */
const same = (one: Used, other: Used) =>
  one.account === other.account &&
  one.model === other.model &&
  one.effort === other.effort &&
  speedOf(one) === speedOf(other);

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
  if (now === undefined || before === undefined || same(before, now)) return [];
  return [{ kind: "tookOver", at: new Date(now.at), from: wordsOf(before), to: wordsOf(now) }];
}
