// A pick in an agent menu that new applications and CV imports follow, so Settings change with it.
import { useRef, useState } from "react";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import { defaultAgent, sameFallback } from "../../shared/fallback.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { setupNamed } from "../../shared/setups.ts";
import type { SettingsState } from "../use-settings.ts";
import type { PickPart } from "./AgentTraits.tsx";

type Saves = Pick<SettingsState, "saveWith">;
type Calls = Pick<ApplyCalmBridge, "getSettings" | "pickNewAgent">;

const errorOf = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/**
 * Runs `pick` after every save before it, on the settings those left, then shows the settings it
 * left. A pick that fails fails here, where its menu says so, and not as a save of Settings.
 */
export async function keptPick<T>(
  { saveWith }: Saves,
  pick: (latest: Settings) => Promise<T>,
  calls: Pick<Calls, "getSettings"> = window.applycalm,
): Promise<T> {
  const ends: ({ readonly answer: T } | { readonly error: Error })[] = [];
  await saveWith(async (latest) => {
    try {
      ends.push({ answer: await pick(latest) });
      return (await calls.getSettings()).settings;
    } catch (error) {
      ends.unshift({ error: errorOf(error) });
      return undefined;
    }
  });
  const [end] = ends;
  if (end === undefined || "error" in end) throw end?.error ?? new Error("The pick was not kept.");
  return end.answer;
}

/** The agent as main takes it, without what only a page knows of it. */
const whole = ({ account, model, effort, serviceTier, pi, openCode, cli }: Agent): Agent => ({
  account,
  model,
  effort,
  serviceTier,
  ...(pi ? { pi } : {}),
  ...(openCode ? { openCode } : {}),
  ...(cli ? { cli } : {}),
});

/**
 * Keeps a pick made where no application is open, on top of the agent `shown` tells once the picks
 * before it are kept, and answers the agent after it.
 */
export const pickNewAgent = (
  state: Saves,
  shown: (latest: Settings) => Agent,
  change: Partial<Agent>,
  calls: Calls = window.applycalm,
): Promise<Agent | null> =>
  keptPick(
    state,
    (latest) => calls.pickNewAgent({ shown: whole(shown(latest)), ...change }),
    calls,
  );

/** The agent the person picked on a new application's page, for the job search it is in. */
interface PickedHere {
  readonly search: string | null;
  readonly agent: Agent;
  /** The agent the page would name without it, whose later change takes the pick's place. */
  readonly over: Agent;
}

/** The agent of `last` while it stands for `search`, over `named`, the page's own by now. */
export function standing(
  last: PickedHere | undefined,
  search: string | null,
  settings: Settings,
  named: Agent,
): Agent | undefined {
  if (last === undefined || last.search !== search) return undefined;
  const { account } = last.agent;
  if (account !== null && setupNamed(settings, account) === undefined) return undefined;
  return sameFallback(last.over, named) ? last.agent : undefined;
}

/**
 * The agent picked on the page of a new application in `search`, which starts it whatever its job
 * search names. `own` is the job search's own agent, if it has one, and `standIn` what stands in for
 * the usual one. A pick lasts while the page is open, its account is in Settings and the agent under
 * it, the search's or the usual one, stays the same.
 */
export function usePickedHere(
  search: string | null,
  state: SettingsState,
  { own, standIn }: { readonly own: Agent | undefined; readonly standIn: Agent | undefined },
) {
  const under = (settings: Settings) => own ?? defaultAgent(settings);
  const [last, show] = useState<PickedHere>();
  // Two quick picks come before the page draws the first.
  const latest = useRef<PickedHere>(undefined);
  const onPick: PickPart = async (change) => {
    const agent = await keptPick(state, async (before) => {
      const shown = whole(
        standing(latest.current, search, before, under(before)) ?? standIn ?? under(before),
      );
      const next = await window.applycalm.pickNewAgent({ shown, ...change });
      const { settings } = await window.applycalm.getSettings();
      if (next !== null) latest.current = { search, agent: next, over: under(settings) };
      return next;
    });
    if (agent !== null) show(latest.current);
    return agent !== null;
  };
  const named = under(state.settings);
  return { picked: standing(last, search, state.settings, named), named, onPick };
}
