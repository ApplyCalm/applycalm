// The agent picked on the page of a new application, kept beside the page's drafts for each job
// search, as T3 Code's draft holds its prompt and its model. It goes once the application started.
import { useState } from "react";
import { defaultAgent, sameFallback } from "../../shared/fallback.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { setupNamed } from "../../shared/setups.ts";
import type { SettingsState } from "../use-settings.ts";
import type { PickPart } from "./AgentTraits.tsx";
import { keptStore, useKept } from "./kept.ts";
import { keptPick, whole } from "./kept-pick.ts";
import { isNewWorkspaceHash } from "./new-start.ts";

interface PickedHere {
  readonly agent: Agent;
  /** The agent the page would name without it, whose later change takes the pick's place. */
  readonly over: Agent;
}

export const picks = keptStore<PickedHere | undefined>(undefined, (pick) => pick === undefined);
const keyOf = (search: string | null) => `new:${search ?? ""}`;

/** Lets go of the pick in `search`, which went. */
export const dropPick = (search: string | null): void =>
  picks.change(keyOf(search), () => undefined);

/**
 * How to let go of the pick in `search` that goes out now, once its application started or it can
 * start none. One the person made meanwhile is for the next application, and stays.
 */
export function pickSent(search: string | null): () => void {
  const key = keyOf(search);
  const sent = picks.get(key);
  return () => picks.change(key, (now) => (now === sent ? undefined : now));
}

/** As `pickSent`, for a Save on the page `hash`. An application's page names no pick, so none goes. */
export const pickSavedOn = (hash: string, search: string | null): (() => void) =>
  isNewWorkspaceHash(hash) ? pickSent(search) : () => undefined;

/** The agent of `last` while it stands over `named`, the page's own by now. */
export function standing(
  last: PickedHere | undefined,
  settings: Settings,
  named: Agent,
): Agent | undefined {
  if (last === undefined) return undefined;
  const { account } = last.agent;
  if (account !== null && setupNamed(settings, account) === undefined) return undefined;
  return sameFallback(last.over, named) ? last.agent : undefined;
}

/**
 * The agent picked for the next application in `search`, over `own`, the search's own agent, or the
 * usual one. It stands while its account is in Settings and the agent under it stays the same.
 */
export function usePickedHere(search: string | null, state: SettingsState, own: Agent | undefined) {
  const key = keyOf(search);
  const [last] = useKept(picks, key);
  const [saving, count] = useState(0);
  const under = (settings: Settings) => own ?? defaultAgent(settings);
  /** Keeps a pick on top of `standIn` while the page shows that one, and else of what it shows. */
  const onPickOver =
    (standIn: Agent | undefined): PickPart =>
    async (change) => {
      count((now) => now + 1);
      try {
        const kept = await keptPick(state, async (before) => {
          // A quick second pick comes before the page draws the first.
          const now = picks.get(key);
          const quick = now === last ? undefined : standing(now, before, under(before));
          const shown = quick ?? standIn ?? standing(last, before, under(before)) ?? under(before);
          const agent = await window.applycalm.pickNewAgent({ shown: whole(shown), ...change });
          const { settings } = await window.applycalm.getSettings();
          if (agent !== null) picks.change(key, () => ({ agent, over: under(settings) }));
          return agent;
        });
        return kept !== null;
      } finally {
        count((now) => now - 1);
      }
    };
  const named = under(state.settings);
  return {
    picked: standing(last, state.settings, named),
    named,
    saving: saving > 0,
    onPickOver,
  };
}
