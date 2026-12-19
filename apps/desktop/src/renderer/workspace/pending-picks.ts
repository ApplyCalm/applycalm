import type { Agent } from "../../shared/job.ts";
import type { PickPart } from "./AgentTraits.tsx";

export const sourceOf = (agent: Agent) =>
  agent.pi ? "pi" : agent.openCode ? "openCode" : (agent.account ?? "codex");

export function pendingPicks() {
  const pending: { choice: Agent; accepted: boolean }[] = [];
  let displayed: Agent | undefined;
  const matches = (choice: Agent) =>
    displayed && sourceOf(choice) === sourceOf(displayed) && choice.model === displayed.model;
  return {
    latest: () => pending.at(-1)?.choice,
    shown(agent: Agent) {
      displayed = agent;
      const first = pending[0];
      if (first?.accepted && matches(first.choice)) pending.shift();
    },
    async save(change: Partial<Agent>, pick: PickPart) {
      const choice = { account: null, model: null, effort: null, serviceTier: null, ...change };
      const next = { choice, accepted: false };
      pending.push(next);
      try {
        next.accepted = (await pick(change)) !== false;
      } finally {
        // Only an accepted pick supersedes earlier clicks. The job can refresh before its reply.
        const index = pending.indexOf(next);
        if (index >= 0) {
          if (next.accepted) pending.splice(0, matches(choice) ? index + 1 : index);
          else pending.splice(index, 1);
        }
      }
    },
  };
}
