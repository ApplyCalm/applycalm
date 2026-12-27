import { type AgentChange, type AgentChoice, changeAgent } from "@applycalm/core/agent-choices";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import type { HelperAsk, HelperAsked } from "../shared/helper-calls.ts";
import type { Agent, AgentPick } from "../shared/job.ts";
import type { NewAgentPick } from "../shared/new-agent.ts";
import type { SearchAgentPick } from "../shared/searches.ts";
import { type ProviderId, providerOfKey } from "../shared/providers.ts";
import { cliOf } from "../shared/settings.ts";
import { settingsSetup, setupNamed } from "../shared/setups.ts";
import { toolSetupOf } from "../shared/tool-setup.ts";
import { type DefaultServices, rememberedLevel, startNewWith } from "./default-agent.ts";
import { recipientOf } from "./helper-targets.ts";
import type { JobServices } from "./job-ipc.ts";
import { harnessOf, type RunAgent, shownAgent } from "./run-agent.ts";
import { choiceOfFallback } from "./stand-in.ts";
import { storedJob } from "./stored-job.ts";

const OWN_CODEX: AgentChoice = { account: null, model: null, effort: null, serviceTier: null };
/** A choice of another provider's setup `account`, its own for null, before its model. */
const onTool = (account: string | null): AgentChoice => ({ ...OWN_CODEX, account });

class StalePick extends Error {}
/** The list a pick was made from no longer holds the model, its level or the account. */
class GonePick extends Error {}

/** What a pick reads and keeps. */
export type PickServices = Pick<
  JobServices,
  "workspace" | "settings" | "agentOf" | "piLevels" | "cliListed" | "cliLevels" | "directModels"
>;
/** What a pick that new applications follow keeps as well. */
export type StickyServices = PickServices & DefaultServices;
type Picked = Omit<AgentPick, "application">;
/** Keeps `change` on top of the pick `base` reads, for an application or a job search. */
type Keep = (
  change: AgentChange,
  base: (stored: AgentChoice | undefined) => AgentChoice,
) => Promise<void>;

/** The setup a pick names, null for the provider's own. One the person removed is no longer there. */
function setupIn(services: PickServices, provider: ProviderId, { account = null }: Picked) {
  if (account === null) return null;
  if (providerOfKey(account) !== provider) throw new Error("The setup is another provider's.");
  if (!setupNamed(services.settings(), account))
    throw new GonePick(`The setup ${account} is not in the settings.`);
  return account;
}

/** Whether the person typed `model` for the setup `account` of `provider`, or its own for null. */
export const isTypedModel = (
  { settings }: PickServices,
  { provider, account, model }: { provider: ProviderId; account: string | null; model: string },
) => (toolSetupOf(settings(), account ?? provider).models ?? []).some(({ id }) => id === model);

function piSelection(services: PickServices, pick: Picked, stored: AgentChoice | undefined) {
  const { model, effort } = pick;
  const now = services.agentOf(stored);
  const settings = services.settings();
  if (!model || pick.openCode || pick.serviceTier !== undefined)
    throw new Error("Invalid Pi choice.");
  const account = setupIn(services, "pi", pick);
  const current = now.account === account ? now : undefined;
  const catalog = services.piLevels(account);
  const levels = catalog?.get(model);
  if (effort !== undefined) {
    // An effort click from the old column must never switch models or providers.
    if (current?.piModel !== model) throw new StalePick();
    if (effort !== null && !levels?.includes(effort)) throw new GonePick("Unknown Pi effort.");
    return { ...onTool(account), piModel: model, effort };
  }
  const own = model === settings.piModel && account === settingsSetup(settings, "pi");
  const saved = own ? settings.piEffort : rememberedLevel(settings, account ?? "pi", model);
  if (saved && !catalog) throw new StalePick();
  const offered = levels ?? isTypedModel(services, { provider: "pi", account, model });
  if (!own && (!offered || (!settings.piInPicker && !settings.piModel && !now.piModel)))
    throw new GonePick("Unknown Pi model.");
  return {
    ...onTool(account),
    piModel: model,
    effort: saved && levels?.includes(saved) ? saved : null,
  };
}

function cliSelection(services: PickServices, pick: Picked, stored: AgentChoice | undefined) {
  const { cli, model, effort, serviceTier } = pick;
  if (!cli || !model || cliOf(model) !== cli || serviceTier !== undefined)
    throw new Error("Invalid provider choice.");
  const account = setupIn(services, cli, pick);
  const { settings, agentOf, cliListed, cliLevels } = services;
  const { cliModel, cliEffort } = settings();
  const now = agentOf(stored);
  const current = now.account === account ? now.cliModel : undefined;
  const own = account === settingsSetup(settings(), cli) ? cliModel : undefined;
  const offered = [own, current].includes(model) || cliListed(model, account);
  if (!offered && !isTypedModel(services, { provider: cli, account, model }))
    throw new GonePick("Unknown provider model.");
  const saved = model === own ? cliEffort : rememberedLevel(settings(), account ?? cli, model);
  const levels = cliLevels(model, account);
  const level = levelOf({ model, effort, current, saved, levels });
  return { ...onTool(account), cliModel: model, effort: level };
}

function openCodeSelection(services: PickServices, pick: Picked, stored: AgentChoice | undefined) {
  const { model, effort, serviceTier } = pick;
  if (!model || serviceTier !== undefined) throw new Error("Invalid OpenCode choice.");
  const account = setupIn(services, "opencode", pick);
  const { openCode: configured, directInPicker } = services.settings();
  const now = services.agentOf(stored);
  const current = now.account === account ? now.openCode?.model : undefined;
  const ids = services.directModels.get(account ?? "opencode");
  const offered =
    ids?.has(model) || isTypedModel(services, { provider: "opencode", account, model });
  if (!(directInPicker || configured || now.openCode) || !offered)
    throw new GonePick("Unknown OpenCode direct model.");
  const levels = ids?.get(model);
  const own = account === settingsSetup(services.settings(), "opencode") ? configured : undefined;
  const saved =
    model === own?.model
      ? own.effort
      : rememberedLevel(services.settings(), account ?? "opencode", model);
  const level = levelOf({ model, effort, current, saved, levels });
  return { ...onTool(account), openCodeModel: model, effort: level };
}

interface LevelFrom {
  readonly model: string;
  readonly effort: string | null | undefined;
  /** The model of the same provider the page shows, if it shows one. */
  readonly current: string | undefined;
  /** The level Settings saved, for its own model or as the person left this one. */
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
 * Settings lists, or none. New applications and CV imports start with the pick from then on.
 */
export async function pickAgent(
  services: StickyServices & Pick<JobServices, "changed">,
  { application, ...change }: AgentPick,
) {
  const id = Number(application);
  try {
    return await takesPick(services, change, async (next, base) => {
      const choice = await services.workspace(changeAgent(id, next, base));
      await startNewWith(services, choice, change);
    });
  } finally {
    services.changed(id);
  }
}

/**
 * Keeps the agent the person picked where no application is open yet, for new applications and CV
 * imports, on top of the one the page showed. Answers it whole, or null for a page out of date.
 */
export async function pickNewAgent(
  services: StickyServices,
  { shown, ...change }: NewAgentPick,
): Promise<Agent | null> {
  let picked: Agent | null = null;
  await takesPick(services, change, async (next, base) => {
    const choice = { ...base(choiceOfFallback(shown)), ...next };
    await startNewWith(services, choice, change);
    picked = shownAgent(services.agentOf(choice));
  });
  return picked;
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
    await keep({}, (stored) => cliSelection(services, change, stored));
    return;
  }
  if (change.openCode) {
    await keep({}, (stored) => openCodeSelection(services, change, stored));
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
