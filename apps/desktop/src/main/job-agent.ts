import { type AgentChange, type AgentChoice, changeAgent } from "@applycalm/core/agent-choices";
import { changeSearchAgent, searchAgents } from "@applycalm/core/search-agents";
import type { HelperAsk, HelperAsked } from "../shared/helper-calls.ts";
import type { Agent, AgentPick } from "../shared/job.ts";
import { sameFallback, sameModel } from "../shared/fallback.ts";
import { rememberedTraits } from "../shared/model-levels.ts";
import type { NewAgentPick } from "../shared/new-agent.ts";
import type { SearchAgentPick } from "../shared/searches.ts";
import type { ToNamed } from "../shared/shown-agent.ts";
import { type ProviderId, providerOfKey } from "../shared/providers.ts";
import { cliOf, type Settings } from "../shared/settings.ts";
import { settingsSetup, setupNamed } from "../shared/setups.ts";
import { toolSetupOf } from "../shared/tool-setup.ts";
import { type DefaultServices, rememberedLevel, startNewWith } from "./default-agent.ts";
import { recipientOf } from "./helper-targets.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { JobServices } from "./job-ipc.ts";
import { choiceOf, choiceOfShown, harnessOf, type RunAgent, shownAgent } from "./run-agent.ts";
import { type StandIns, stillNamed } from "./stand-in.ts";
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
  // The model in use picked again keeps its level, as in T3 Code.
  const left = own ? settings.piEffort : rememberedLevel(settings, account ?? "pi", model);
  const saved = current?.piModel === model ? current.effort : left;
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
  const left = model === own ? cliEffort : rememberedLevel(settings(), account ?? cli, model);
  const saved = current === model ? now.effort : left;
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
  const remembered = rememberedLevel(services.settings(), account ?? "opencode", model);
  const left = model === own?.model ? own.effort : remembered;
  const saved = current === model ? now.effort : left;
  const level = levelOf({ model, effort, current, saved, levels });
  return { ...onTool(account), openCodeModel: model, effort: level };
}

interface LevelFrom {
  readonly model: string;
  readonly effort: string | null | undefined;
  /** The model of the same provider the page shows, if it shows one. */
  readonly current: string | undefined;
  /**
   * The level the model in use has, where null is the tool's own, or for another model the one
   * Settings saved, for its own model or as the person left this one.
   */
  readonly saved: string | null | undefined;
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
async function pickAgent(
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

/** The levels the lists tell for the model of `choice`, or undefined while none does. */
function levelsFor(services: PickServices, choice: AgentChoice): readonly string[] | undefined {
  const { account, piModel, openCodeModel, cliModel } = choice;
  if (piModel !== undefined) return services.piLevels(account)?.get(piModel);
  if (openCodeModel !== undefined)
    return services.directModels.get(account ?? "opencode")?.get(openCodeModel);
  return cliModel === undefined ? undefined : services.cliLevels(cliModel, account);
}

/** The agents the app itself saved, which a page shows also while the menu lists them no more. */
async function savedAgents({ workspace, settings, agentOf }: PickServices): Promise<AgentChoice[]> {
  const { fallback } = settings();
  const own = [...(await workspace(searchAgents)).values()];
  return [
    choiceOf(agentOf(undefined)),
    ...own,
    ...(fallback === undefined ? [] : [choiceOfShown(fallback)]),
  ];
}

/**
 * Whether the person can pick `choice` now, whole: one the app saved for new applications, for a job
 * search or for a limit, or one whose model and level pass as a pick in the agent menu does. A page
 * may name any other.
 */
async function offersChoice(services: PickServices, choice: AgentChoice): Promise<boolean> {
  const agent = services.agentOf(choice);
  if (agent.removed) return false;
  const shown = shownAgent(agent);
  const { account, model, effort, pi, openCode, cli } = shown;
  const saved = await savedAgents(services);
  const like = (same: typeof sameModel) =>
    saved.find((one) => same(shownAgent(services.agentOf(one)), shown));
  if (like(sameFallback)) return true;
  const tool = {
    ...(pi ? { pi } : {}),
    ...(openCode ? { openCode } : {}),
    ...(cli ? { cli } : {}),
  };
  try {
    // A level of a saved agent's model builds on that agent, as a press on its page does.
    await savePick(services, { ...tool, account, model }, async (_change, base) => {
      base(like(sameModel));
    });
  } catch (error) {
    if (error instanceof GonePick || error instanceof StalePick) return false;
    throw error;
  }
  const levelled = effort !== null && harnessOf(agent) !== "codex";
  return !levelled || levelsFor(services, choice)?.includes(effort) === true;
}

/** `services` for a start whose agent a page names, which is checked as a pick is. */
export function withOffers<S extends PickServices & StandIns>(services: S) {
  const offering = {
    ...services,
    offers: (choice: AgentChoice) => offersChoice(services, choice),
  };
  return {
    ...offering,
    namedStands: (to: ToNamed, search: string | null) => stillNamed(offering, to, search),
  };
}

/**
 * Keeps the agent the person picked where no application is open yet, for new applications and CV
 * imports. It builds on the one the page showed while that one is on offer, and else on the usual
 * one. Answers the agent as it was kept, or null when it was not.
 */
async function pickNewAgent(
  services: StickyServices,
  { shown, ...change }: NewAgentPick,
): Promise<Agent | null> {
  if (Object.keys(change).length === 0) return null;
  const from = choiceOfShown(shown);
  const stored = (await offersChoice(services, from)) ? from : undefined;
  const usual = sameModel(shown, shownAgent(services.agentOf(undefined)));
  let picked: Agent | null = null;
  await takesPick(services, change, async (next, base) => {
    const choice = { ...base(stored), ...next };
    const kept = await startNewWith(services, choice, change);
    if (kept === "usual") picked = shownAgent(services.agentOf(undefined));
    // A level of the usual agent that is another by now is no pick of this page.
    else if (kept === "here" && !usual) picked = shownAgent(services.agentOf(choice));
  });
  return picked;
}

/** The picks of a message box and of an import, each on what the one before it left. */
export function agentPicks(
  services: Parameters<typeof pickAgent>[0] & Pick<JobServices, "actionFailed">,
) {
  const picking = oneAtATime();
  return {
    inApplication: (pick: AgentPick) =>
      picking.inTurn(() => pickAgent(services, pick)).catch(services.actionFailed),
    forNew: (pick: NewAgentPick) => picking.inTurn(() => pickNewAgent(services, pick)),
  };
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

/** Codex on `account` as Settings keep it, also while they name another provider's model. */
function savedCodex(settings: Settings, account: string | null): AgentChoice | undefined {
  const { codexAccount = null, codexModel, codexEffort, codexServiceTier } = settings;
  if (codexAccount !== account) return undefined;
  return {
    account,
    model: codexModel || null,
    effort: codexEffort || null,
    serviceTier: codexServiceTier || null,
  };
}

/** What a pick of Codex changes: the agent shown, at the level and speed its next model had. */
function codexBase(settings: Settings, agent: RunAgent, { account, model }: Picked): AgentChoice {
  const onCodex = harnessOf(agent) === "codex";
  if (!onCodex && account === undefined) throw new StalePick();
  const now = onCodex
    ? { account: agent.account, model: agent.model }
    : (savedCodex(settings, account ?? null) ?? OWN_CODEX);
  const before = onCodex ? { effort: agent.effort, serviceTier: agent.serviceTier } : {};
  const next = {
    account: account === undefined ? now.account : account,
    model: model === undefined ? now.model : model,
  };
  const same = next.account === now.account && next.model === now.model;
  if (onCodex && same) return { ...OWN_CODEX, ...next, ...before };
  const saved = savedCodex(settings, next.account);
  const had =
    saved?.model === next.model
      ? { effort: saved.effort, serviceTier: saved.serviceTier }
      : rememberedTraits(settings, next.account ?? "codex", next.model);
  return { ...OWN_CODEX, ...next, ...before, ...had };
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
  await keep(change, (stored) => codexBase(services.settings(), services.agentOf(stored), change));
}
