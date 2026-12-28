import { useRef, useState } from "react";
import type { Agent } from "../../shared/job.ts";
import type { PickPart } from "./AgentTraits.tsx";

/** An agent whose model is not known yet, as an account just picked takes the one it had before. */
export type Picked = Omit<Agent, "model"> & { readonly model: string | null | undefined };

/** The setup an agent runs on, as the agent menu lists it (sources.ts). */
export const sourceOf = (agent: Omit<Agent, "model">): string =>
  agent.account ?? agent.cli ?? (agent.pi ? "pi" : agent.openCode ? "openCode" : "codex");

/** Whether `id` is the person's own Codex or an account they added to it. */
export const isCodexSource = (id: string) => id === "codex" || id.startsWith("codex-");

export function usePickResult(pick: PickPart) {
  /** Why the last pick changed nothing: it was not saved, or the menu offers it no more. */
  const [failed, setFailed] = useState<"unsaved" | "gone">();
  const latest = useRef(0);
  const onPick: PickPart = async (change) => {
    const attempt = ++latest.current;
    setFailed(undefined);
    try {
      const kept = (await pick(change)) !== false;
      if (!kept && latest.current === attempt) setFailed("gone");
      return kept;
    } catch {
      // An IPC rejection happens before the main process can display its usual notice.
      if (latest.current === attempt) setFailed("unsaved");
      return false;
    }
  };
  return { onPick, failed };
}

export function pendingPicks() {
  const pending: { choice: Picked; accepted: boolean }[] = [];
  let displayed: Agent | undefined;
  const matches = ({ choice }: (typeof pending)[number]) =>
    displayed !== undefined &&
    sourceOf(choice) === sourceOf(displayed) &&
    (choice.model === undefined || choice.model === displayed.model);
  return {
    latest: () => pending.at(-1)?.choice,
    shown(agent: Agent) {
      displayed = agent;
      const first = pending[0];
      if (first?.accepted && matches(first)) pending.shift();
    },
    async save(change: Partial<Agent>, pick: PickPart) {
      const none = { account: null, effort: null, serviceTier: null };
      const next = { choice: { ...none, ...change, model: change.model }, accepted: false };
      pending.push(next);
      try {
        next.accepted = (await pick(change)) !== false;
        return next.accepted;
      } finally {
        // Only an accepted pick supersedes earlier clicks. The job can refresh before its reply.
        const index = pending.indexOf(next);
        if (index >= 0) {
          if (next.accepted) pending.splice(0, matches(next) ? index + 1 : index);
          else pending.splice(index, 1);
        }
      }
    },
  };
}
