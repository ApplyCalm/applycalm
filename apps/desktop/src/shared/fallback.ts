// The fallback agent of Settings: what a pick in its menu makes of it (T3_FEATURES §8).
import type { Agent } from "./job.ts";
import { cliOf, type Settings } from "./settings.ts";

const OWN_CODEX: Agent = { account: null, model: null, effort: null, serviceTier: null };
const onCodex = ({ pi, openCode, cli }: Partial<Agent>) => !pi && !openCode && !cli;

/** The agent of Settings, which new applications start with. */
export function defaultAgent(settings: Settings): Agent {
  const { piModel, openCode, cliModel } = settings;
  const cli = cliOf(cliModel);
  // Settings keep one agent, so only the level of its own model can be saved.
  const effort = settings.piEffort ?? openCode?.effort ?? settings.cliEffort ?? null;
  const tool = { account: null, effort, serviceTier: null };
  if (piModel) return { ...tool, pi: true, model: piModel };
  if (openCode) return { ...tool, openCode: true, model: openCode.model };
  if (cli && cliModel) return { ...tool, cli, model: cliModel };
  return {
    account: settings.codexAccount ?? null,
    model: settings.codexModel || null,
    effort: settings.codexEffort || null,
    serviceTier: settings.codexServiceTier || null,
  };
}

/** `agent` with `change`, the part of it the person picked. Another provider leaves none of it. */
export function pickedOn(agent: Agent, change: Partial<Agent>): Agent {
  const stays = onCodex(agent) && onCodex(change);
  return { ...(stays ? agent : OWN_CODEX), ...change };
}

export const sameFallback = (one: Agent, other: Agent): boolean =>
  one.pi === other.pi &&
  one.openCode === other.openCode &&
  one.cli === other.cli &&
  one.account === other.account &&
  one.model === other.model &&
  one.effort === other.effort &&
  one.serviceTier === other.serviceTier;
