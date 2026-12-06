// The Workspace's picker of the agent that runs an application's next turn (T3_FEATURES row 68).
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import type { CodexOverview } from "../../shared/settings-info.ts";
import type { AgentWords } from "../preview/model.ts";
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

/** The words of an agent. The person's own Codex has no account name. */
export const agentWords = (agent: Agent, accounts: readonly CodexAccount[]): AgentWords => ({
  name: accounts.find((account) => account.id === agent.account)?.name ?? null,
  model: agent.model,
  effort: agent.effort,
  serviceTier: agent.serviceTier,
});
