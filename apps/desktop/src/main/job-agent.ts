import { type AgentChoice, changeAgent } from "@applycalm/core/agent-choices";
import type { AgentPick } from "../shared/job.ts";
import type { JobServices } from "./job-ipc.ts";

const OWN_CODEX: AgentChoice = { account: null, model: null, effort: null, serviceTier: null };

class StalePick extends Error {}

function piSelection(services: JobServices, pick: AgentPick, stored: AgentChoice | undefined) {
  const { model, effort } = pick;
  const current = services.agentOf(stored);
  const settings = services.settings();
  if (!model || pick.openCode || pick.account !== undefined || pick.serviceTier !== undefined)
    throw new Error("Invalid Pi choice.");
  const levels = services.piLevels.get(model);
  if (effort !== undefined) {
    // An effort click from the old column must never switch models or providers.
    if (current.piModel !== model) throw new StalePick();
    if (effort !== null && !levels?.includes(effort)) throw new Error("Unknown Pi effort.");
    return { ...OWN_CODEX, piModel: model, effort };
  }
  if (model === settings.piModel) {
    const saved = settings.piEffort;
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
  if (change.pi) {
    try {
      await services.workspace(
        changeAgent(Number(application), {}, (stored) =>
          piSelection(services, { application, ...change }, stored),
        ),
      );
    } catch (error) {
      if (!(error instanceof StalePick)) throw error;
    }
    services.changed(Number(application));
    return;
  }
  if (change.openCode) {
    const { model, account, effort, serviceTier } = change;
    if (!model || account !== undefined || effort !== undefined || serviceTier !== undefined)
      throw new Error("Invalid OpenCode choice.");
    await services.workspace(
      changeAgent(Number(application), {}, (stored) => {
        const { openCode: configured, directInPicker } = services.settings();
        const current = services.agentOf(stored).openCode;
        const saved = model === configured?.model || model === current?.model;
        const listed = services.directModels.ids?.has(model) ?? saved;
        if (!(directInPicker || configured || current) || !listed)
          throw new Error("Unknown OpenCode direct model.");
        return { ...OWN_CODEX, openCodeModel: model };
      }),
    );
    services.changed(Number(application));
    return;
  }
  const { account } = change;
  // An account Settings no longer lists resolves to the person's own Codex.
  if (account !== undefined && account !== null)
    if (services.agentOf({ ...OWN_CODEX, account }).account !== account)
      throw new Error(`Codex account ${account} is not in the settings.`);
  const shown = (stored: AgentChoice | undefined): AgentChoice => {
    const agent = services.agentOf(stored);
    if (agent.piModel || agent.openCode) {
      if (account === undefined) throw new StalePick();
      return OWN_CODEX;
    }
    const { account: selected, model, effort, serviceTier } = agent;
    return { account: selected, model, effort, serviceTier };
  };
  try {
    await services.workspace(changeAgent(Number(application), change, shown));
  } catch (error) {
    // The picker can still show Codex controls while a provider change reaches the page.
    if (!(error instanceof StalePick)) throw error;
  }
  services.changed(Number(application));
}
