// The Workspace's picker of the agent that runs an application's next turn (T3_FEATURES row 68).
import { offeredChoice } from "@applycalm/harness-bridge/codex/traits";
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import type { CodexOverview } from "../../shared/settings-info.ts";
import type { AgentWords } from "../preview/model.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { type EffortRow, type TraitRows, traitRows } from "../settings/providers/codex-traits.ts";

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
 * The reasoning row of the model the agent runs: null when the catalog lists the model with no
 * level, and undefined when it does not list the model, so nothing was read of its levels.
 */
export function pickedEffort(
  overview: CodexOverview | undefined,
  agent: Agent,
): EffortRow | null | undefined {
  const id = agent.model ?? overview?.ownModel;
  if (overview === undefined || !overview.models.some((item) => item.id === id)) return undefined;
  return agentTraits(overview, agent).effort;
}

export interface ModelRows {
  /** Codex's own model when no row of the list tells it, for the first row to name. */
  readonly named: string | null;
  readonly listed: readonly { readonly id: string; readonly name: string; readonly own: boolean }[];
  /** A picked model the list lacks, which stands by its id. */
  readonly missing: string | null;
}

/** The picker's model rows, after the first one, which takes Codex's own model. */
export function modelRows(overview: CodexOverview | undefined, model: string | null): ModelRows {
  const own = overview?.ownModel ?? null;
  const listed = (overview?.models ?? []).map((item) => ({
    id: item.id,
    name: item.displayName,
    own: item.id === own,
  }));
  return {
    named: listed.some((item) => item.own) ? null : own,
    listed,
    missing: model === null || listed.some((item) => item.id === model) ? null : model,
  };
}

/**
 * The change that moves the agent to another account. The model goes back to that account's own, as
 * its catalog may lack this one. Effort and speed stay, and the run drops what the model does not offer.
 */
export const onAccount = (agent: Pick<Agent, "account">, account: string | null): Partial<Agent> =>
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

/** Whether a speed is Codex's Fast, by its id or by `fast`, its id in an older catalog. */
export const isFast = (speed: string | null): boolean => speed === "priority" || speed === "fast";

/** What Codex's list says of the model the agent runs, its own when none is picked. */
export function codexModel(view: CodexView, { model }: Agent) {
  const overview = ready(view);
  const id = model ?? overview?.ownModel;
  return overview?.models.find((item) => item.id === id);
}

/** A check that answered with Codex's state, which may list models. */
export const ready = (view: CodexView): CodexOverview | undefined =>
  typeof view === "string" || ["missing", "error", "homeChanged"].includes(view.state)
    ? undefined
    : view;

type ModelsStatus =
  | "checking"
  | "missing"
  | "failed"
  | "folderUnusable"
  | "homeChanged"
  | "accountFolderChanged";

/** Why the models column lists none: a check under way or failed, or a folder unusable or changed. */
export function modelsStatus(view: CodexView): ModelsStatus | undefined {
  if (view === "loading") return "checking";
  if (typeof view !== "string" && view.state === "missing") return "missing";
  if (typeof view !== "string" && view.state === "homeChanged")
    return view.accountFolderChanged === true ? "accountFolderChanged" : "homeChanged";
  if (typeof view !== "string" && view.folderUnusable === true) return "folderUnusable";
  return ready(view) === undefined ? "failed" : undefined;
}

/** Whether a check lists models, so the picker need not read it again. */
export const listsModels = (view: CodexView): boolean => (ready(view)?.models.length ?? 0) > 0;
