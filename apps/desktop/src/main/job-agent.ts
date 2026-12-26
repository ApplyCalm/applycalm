import { type AgentChange, type AgentChoice, changeAgent } from "@applycalm/core/agent-choices";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import type { HelperAsk, HelperAsked } from "../shared/helper-calls.ts";
import type { AgentPick } from "../shared/job.ts";
import type { SearchAgentPick } from "../shared/searches.ts";
import { cliOf } from "../shared/settings.ts";
import { recipientOf } from "./helper-targets.ts";
import type { JobServices } from "./job-ipc.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";
import { storedJob } from "./stored-job.ts";

const OWN_CODEX: AgentChoice = { account: null, model: null, effort: null, serviceTier: null };

class StalePick extends Error {}
/** The list a pick was made from no longer holds the model, its level or the account. */
class GonePick extends Error {}

/** What a pick reads and keeps. */
export type PickServices = Pick<
  JobServices,
  "workspace" | "settings" | "agentOf" | "piLevels" | "cliListed" | "cliLevels" | "directModels"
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
    if (effort !== null && !levels?.includes(effort)) throw new GonePick("Unknown Pi effort.");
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
    throw new GonePick("Unknown Pi model.");
  return { ...OWN_CODEX, piModel: model };
}

interface LevelFrom {
  readonly model: string;
  readonly effort: string | null | undefined;
  /** The model of the same provider the page shows, if it shows one. */
  readonly current: string | undefined;
  /** The level Settings saved, when `model` is its model. */
  readonly saved: string | undefined;
  /** The levels of `model`, or undefined while nothing has said. */
  readonly levels: readonly string[] | undefined;
}

/** The level the picked model runs at: the one picked, the one Settings saved for it, or none. */
function levelOf({ model, effort, current, saved, levels }: LevelFrom): string | null {
  // The turn asks the tool once more, so a saved level nobody could check yet stays.
  if (effort === undefined) return saved && (levels?.includes(saved) ?? true) ? saved : null;
  // A level clicked in the column of the model before must never switch models.
  if (current !== model) throw new StalePick();
  if (effort !== null && !levels?.includes(effort)) throw new GonePick("Unknown reasoning level.");
  return effort;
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

/**
 * The agent the person named with `@` for one message, or undefined once it is not on offer any
 * more, as with a removed account. `picked` is the application's own, which this leaves as it is.
 */
export async function agentNamed(
  services: PickServices,
  part: Picked,
  picked: AgentChoice | undefined,
): Promise<RunAgent | undefined> {
  let choice: AgentChoice | undefined;
  // The rules of a pick for the application's own agent.
  try {
    await savePick(services, part, async (change, base) => {
      choice = { ...base(picked), ...change };
    });
  } catch (error) {
    // The box keeps its model while Settings changes the lists that offered it.
    if (error instanceof GonePick || error instanceof StalePick) return undefined;
    throw error;
  }
  const agent = choice && services.agentOf(choice);
  return agent?.removed ? undefined : agent;
}

/** Starts the helper the person asked, once its provider is still the one their notice named. */
export async function askHelper(
  services: PickServices & { readonly runs: Pick<JobServices["runs"], "askHelper"> },
  { application, text, agent: part, to }: HelperAsk,
): Promise<HelperAsked> {
  const id = Number(application);
  const { picked } = await services.workspace(storedJob(id));
  const agent = await agentNamed(services, part, picked);
  if (agent === undefined || recipientOf(agent) !== to) return "changed";
  return services.runs.askHelper(id, text, agent);
}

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
    if (!model || cliOf(model) !== cli || [account, serviceTier].some((part) => part !== undefined))
      throw new Error("Invalid provider choice.");
    await keep({}, (stored) => {
      const { cliModel, cliEffort } = services.settings();
      const current = services.agentOf(stored).cliModel;
      if (![cliModel, current].includes(model) && !services.cliListed(model))
        throw new GonePick("Unknown provider model.");
      const saved = model === cliModel ? cliEffort : undefined;
      const levels = services.cliLevels(model);
      const level = levelOf({ model, effort, current, saved, levels });
      return { ...OWN_CODEX, cliModel: model, effort: level };
    });
    return;
  }
  if (change.openCode) {
    const { model, account, effort, serviceTier } = change;
    if (!model || account !== undefined || serviceTier !== undefined)
      throw new Error("Invalid OpenCode choice.");
    await keep({}, (stored) => {
      const { openCode: configured, directInPicker } = services.settings();
      const current = services.agentOf(stored).openCode?.model;
      const { ids } = services.directModels;
      if (!(directInPicker || configured || current) || !ids?.has(model))
        throw new GonePick("Unknown OpenCode direct model.");
      const levels = ids.get(model);
      const saved = model === configured?.model ? configured.effort : undefined;
      const level = levelOf({ model, effort, current, saved, levels });
      return { ...OWN_CODEX, openCodeModel: model, effort: level };
    });
    return;
  }
  const { account } = change;
  if (account !== undefined && account !== null)
    if (services.agentOf({ ...OWN_CODEX, account }).removed)
      throw new GonePick(`Codex account ${account} is not in the settings.`);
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
