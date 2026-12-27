// The fallback agent of Settings: what a pick in its menu makes of it (T3_FEATURES §3).
import type { Agent } from "./job.ts";
import type { ProviderId } from "./providers.ts";
import { cliOf, type Settings } from "./settings.ts";
import { settingsSetup } from "./setups.ts";

const OWN_CODEX: Agent = { account: null, model: null, effort: null, serviceTier: null };
const onCodex = ({ pi, openCode, cli }: Partial<Agent>) => !pi && !openCode && !cli;

/** The provider new applications start on. */
const startsOn = ({ piModel, openCode, cliModel }: Settings): ProviderId =>
  piModel ? "pi" : openCode ? "opencode" : (cliOf(cliModel) ?? "codex");

/** The agent of Settings, which new applications start with. */
export function defaultAgent(settings: Settings): Agent {
  const { piModel, openCode, cliModel } = settings;
  const cli = cliOf(cliModel);
  // Settings keep one agent, so only the level of its own model can be saved.
  const effort = settings.piEffort ?? openCode?.effort ?? settings.cliEffort ?? null;
  const tool = { account: settingsSetup(settings, startsOn(settings)), effort, serviceTier: null };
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

/** Whether two agents are the same model on the same account, at any level and speed. */
export const sameModel = (one: Agent, other: Agent): boolean =>
  one.pi === other.pi &&
  one.openCode === other.openCode &&
  one.cli === other.cli &&
  one.account === other.account &&
  one.model === other.model;

/**
 * The fallback agent once the person picked `change` while the page showed `shown`, or nothing to
 * save. A level or a speed is for the shown agent alone, and an earlier pick can have been saved
 * since. Only those presses name a level, as a pick of a model leaves the old one's.
 */
export function fallbackAfter(
  settings: Settings,
  shown: Agent,
  change: Partial<Agent>,
): Agent | undefined {
  const { fallback } = settings;
  const part = change.effort !== undefined || change.serviceTier !== undefined;
  if (part && (fallback === undefined || !sameModel(fallback, shown))) return undefined;
  return pickedOn(fallback ?? defaultAgent(settings), change);
}

export const sameFallback = (one: Agent, other: Agent): boolean =>
  sameModel(one, other) && one.effort === other.effort && one.serviceTier === other.serviceTier;
