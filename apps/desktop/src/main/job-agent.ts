import { type AgentChange, type AgentChoice, changeAgent } from "@applycalm/core/agent-choices";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import type { AgentPick } from "../shared/job.ts";
import type { SearchAgentPick } from "../shared/searches.ts";
import { cliOf } from "../shared/settings.ts";
import type { JobServices } from "./job-ipc.ts";
import { harnessOf } from "./run-agent.ts";

const OWN_CODEX: AgentChoice = { account: null, model: null, effort: null, serviceTier: null };

class StalePick extends Error {}

/** What a pick reads and keeps. */
export type PickServices = Pick<
  JobServices,
  "workspace" | "settings" | "agentOf" | "piLevels" | "cliListed" | "directModels"
>;
type Picked = Omit<AgentPick, "application">;
/** Keeps `change` on top of the pick `base` reads, for an application or a job search. */
type Keep = (
  change: AgentChange,
  base: (stored: AgentChoice | undefined) => AgentChoice,
) => Promise<void>;

function piSelection(services: PickServices, pick: Picked, stored: AgentChoice | undefined) {
  const { model, effort } = pick;
  const current = services.agentOf(stored);
  const settings = services.settings();
  if (!model || pick.openCode || pick.account !== undefined || pick.serviceTier !== undefined)
    throw new Error("Invalid Pi choice.");
  const catalog = services.piLevels();
  const levels = catalog?.get(model);
  if (effort !== undefined) {
    // An effort click from the old column must never switch models or providers.
    if (current.piModel !== model) throw new StalePick();
    if (effort !== null && !levels?.includes(effort)) throw new Error("Unknown Pi effort.");
    return { ...OWN_CODEX, piModel: model, effort };
  }
  if (model === settings.piModel) {
    const saved = settings.piEffort;
    if (saved && !catalog) throw new StalePick();
    return {
      ...OWN_CODEX,
      piModel: model,
      effort: saved && levels?.includes(saved) ? saved : null,
    };
  }
  if (!levels || (!settings.piInPicker && !settings.piModel && !current.piModel))
    throw new Error("Unknown Pi model.");
  return { ...OWN_CODEX, piModel: model };
}

/**
 * Keeps the part of an application's agent the person picked, on top of the agent its page shows,
 * so a pick made before the page showed the one before it keeps both. The page names an account
 * Settings lists, or none.
 */
export async function pickAgent(services: JobServices, { application, ...change }: AgentPick) {
  const id = Number(application);
  const accepted = await takesPick(services, change, (next, base) =>
    services.workspace(changeAgent(id, next, base)),
  );
  services.changed(id);
  return accepted;
}

/** Keeps the part of the agent the person picked for a job search's new applications. */
export const pickSearchAgent = (services: PickServices, { search, ...change }: SearchAgentPick) =>
  takesPick(services, change, (next, base) =>
    services.workspace(changeSearchAgent(Number(search), next, base)),
  );

async function takesPick(services: PickServices, change: Picked, keep: Keep): Promise<boolean> {
  try {
    await savePick(services, change, keep);
    return true;
  } catch (error) {
    // The picker can still show the previous model's controls while the page refreshes.
    if (!(error instanceof StalePick)) throw error;
    return false;
  }
}

async function savePick(services: PickServices, change: Picked, keep: Keep) {
  if (change.pi) {
    await keep({}, (stored) => piSelection(services, change, stored));
    return;
  }
  if (change.cli) {
    const { cli, model, account, effort, serviceTier } = change;
    if (
      !model ||
      cliOf(model) !== cli ||
      [account, effort, serviceTier].some((part) => part !== undefined)
    )
      throw new Error("Invalid provider choice.");
    await keep({}, (stored) => {
      const known = [services.settings().cliModel, services.agentOf(stored).cliModel];
      if (!known.includes(model) && !services.cliListed(model))
        throw new Error("Unknown provider model.");
      return { ...OWN_CODEX, cliModel: model };
    });
    return;
  }
  if (change.openCode) {
    const { model, account, effort, serviceTier } = change;
    if (!model || account !== undefined || effort !== undefined || serviceTier !== undefined)
      throw new Error("Invalid OpenCode choice.");
    await keep({}, (stored) => {
      const { openCode: configured, directInPicker } = services.settings();
      const current = services.agentOf(stored).openCode;
      const listed = services.directModels.ids?.has(model);
      if (!(directInPicker || configured || current) || !listed)
        throw new Error("Unknown OpenCode direct model.");
      return { ...OWN_CODEX, openCodeModel: model };
    });
    return;
  }
  const { account } = change;
  // An account Settings no longer lists resolves to the person's own Codex.
  if (account !== undefined && account !== null)
    if (services.agentOf({ ...OWN_CODEX, account }).account !== account)
      throw new Error(`Codex account ${account} is not in the settings.`);
  const shown = (stored: AgentChoice | undefined): AgentChoice => {
    const agent = services.agentOf(stored);
    if (harnessOf(agent) !== "codex") {
      if (account === undefined) throw new StalePick();
      return OWN_CODEX;
    }
    const { account: selected, model, effort, serviceTier } = agent;
    return { account: selected, model, effort, serviceTier };
  };
  await keep(change, shown);
}
