import { type AgentChoice, changeAgent } from "@applycalm/core/agent-choices";
import type { AgentPick } from "../shared/job.ts";
import type { JobServices } from "./job-ipc.ts";

const OWN_CODEX: AgentChoice = { account: null, model: null, effort: null, serviceTier: null };

class CodexDeselected extends Error {}

/**
 * Keeps the part of an application's agent the person picked, on top of the agent its page shows,
 * so a pick made before the page showed the one before it keeps both. The page names an account
 * Settings lists, or none.
 */
export async function pickAgent(services: JobServices, { application, ...change }: AgentPick) {
  if (change.pi) {
    const piModel = services.settings().piModel;
    if (!piModel || piModel !== change.model || change.openCode)
      throw new Error("Choose the Pi model in Settings first.");
    await services.workspace(
      changeAgent(Number(application), { ...OWN_CODEX, piModel }, () => OWN_CODEX),
    );
    services.changed(Number(application));
    return;
  }
  if (change.openCode) {
    const choice = services.settings().openCode;
    if (choice?.source !== "direct" || choice.model !== change.model)
      throw new Error("Choose the direct model in Settings first.");
    const pick = { ...OWN_CODEX, openCodeModel: choice.model };
    await services.workspace(changeAgent(Number(application), pick, () => OWN_CODEX));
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
      if (account === undefined) throw new CodexDeselected();
      return OWN_CODEX;
    }
    const { account: selected, model, effort, serviceTier } = agent;
    return { account: selected, model, effort, serviceTier };
  };
  try {
    await services.workspace(changeAgent(Number(application), change, shown));
  } catch (error) {
    // The picker can still show Codex controls while a provider change reaches the page.
    if (!(error instanceof CodexDeselected)) throw error;
  }
  services.changed(Number(application));
}
