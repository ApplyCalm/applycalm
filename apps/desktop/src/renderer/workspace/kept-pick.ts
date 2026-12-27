// A pick in an agent menu that new applications and CV imports follow, so Settings change with it.
import { useState } from "react";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { setupNamed } from "../../shared/setups.ts";
import type { SettingsState } from "../use-settings.ts";
import type { PickPart } from "./AgentTraits.tsx";

/** Runs `pick`, then shows the settings it left, so every page names who gets the details next. */
export async function keptPick<T>(
  { saveWith }: Pick<SettingsState, "saveWith">,
  pick: () => Promise<T>,
): Promise<T> {
  const answers: T[] = [];
  const kept = await saveWith(async () => {
    answers.push(await pick());
    return (await window.applycalm.getSettings()).settings;
  });
  const [answer] = answers;
  if (!kept || answer === undefined) throw new Error("The pick of an agent was not kept.");
  return answer;
}

/** Keeps a pick made on `shown` where no application is open, and answers the agent after it. */
export const pickNewAgent = (
  state: Pick<SettingsState, "saveWith">,
  shown: Agent,
  change: Partial<Agent>,
): Promise<Agent | null> => {
  const { account, model, effort, serviceTier, pi, openCode, cli } = shown;
  const tool = {
    ...(pi ? { pi } : {}),
    ...(openCode ? { openCode } : {}),
    ...(cli ? { cli } : {}),
  };
  const whole = { account, model, effort, serviceTier, ...tool };
  return keptPick(state, () => window.applycalm.pickNewAgent({ shown: whole, ...change }));
};

/** The agent the person picked on a new application's page, for the job search it is in. */
interface PickedHere {
  readonly search: string | null;
  readonly agent: Agent;
}

/**
 * The agent picked on the page of a new application in `search`, which starts it whatever its job
 * search names. It lasts while the page is open and its account is in Settings.
 */
export function usePickedHere(search: string | null, state: SettingsState) {
  const [last, keep] = useState<PickedHere>();
  const agent = last?.search === search ? last.agent : undefined;
  const gone = agent?.account != null && !isListed(state.settings, agent.account);
  const pick =
    (shown: Agent): PickPart =>
    async (change) => {
      const next = await pickNewAgent(state, shown, change);
      if (next !== null) keep({ search, agent: next });
      return next !== null;
    };
  return { picked: gone ? undefined : agent, pick };
}

const isListed = (settings: Settings, account: string) =>
  setupNamed(settings, account) !== undefined;
