// The Workspace's picker of the agent that runs an application's next turn (T3_FEATURES row 68).
import { offeredChoice } from "@applycalm/harness-bridge/codex/traits";
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import type { CodexOverview } from "../../shared/settings-info.ts";
import type { AgentWords } from "../preview/model.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { type TraitRows, traitRows } from "../settings/providers/codex-traits.ts";

/**
 * The Reasoning and Speed rows of the model the agent runs, by the reading its run makes. No model
 * picked runs Codex's own, not the one Settings names for applications with no pick.
 */
export const agentTraits = (overview: CodexOverview, agent: Agent): TraitRows =>
  traitRows(
    { ...overview, activeModel: agent.model ?? overview.ownModel },
    { effort: agent.effort ?? undefined, serviceTier: agent.serviceTier ?? undefined },
  );

/**
 * The change that moves the agent to another account. The model goes back to that account's own, as
 * its catalog may lack this one. Effort and speed stay, and the run drops what the model does not offer.
 */
export const onAccount = (agent: Agent, account: string | null): Partial<Agent> =>
  account === agent.account ? {} : { account, model: null };

/**
 * The words of an agent. With its account's catalog, they leave out an effort or speed the model
 * does not offer, as its run drops them. A catalog with no models tells nothing, as when Codex is
 * signed out. The person's own Codex has no account name.
 */
export function agentWords(
  agent: Agent,
  accounts: readonly CodexAccount[],
  overview?: CodexOverview,
): AgentWords {
  const name = accounts.find((account) => account.id === agent.account)?.name ?? null;
  const { model, effort, serviceTier } = agent;
  if (overview === undefined || overview.models.length === 0)
    return { name, model, effort, serviceTier };
  const id = model ?? overview.ownModel;
  const traits = overview.models.find((item) => item.id === id);
  const chosen = { effort: effort ?? undefined, serviceTier: serviceTier ?? undefined };
  const sent = traits === undefined ? {} : offeredChoice(traits, chosen);
  return { name, model, effort: sent.effort ?? null, serviceTier: sent.serviceTier ?? null };
}

/** A check that answered with Codex's state, which may list models. */
export const ready = (view: CodexView): CodexOverview | undefined =>
  typeof view === "string" || view.state === "missing" || view.state === "error" ? undefined : view;

/** Whether a check lists models, so the picker need not read it again. */
export const listsModels = (view: CodexView): boolean => (ready(view)?.models.length ?? 0) > 0;
