// Which provider, model and level an agent may name for its helper (ARCHITECTURE §3.7): those of
// the person's agent menu alone, so a helper never reaches a provider they did not add.
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { type CliProvider, isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { Provider } from "@applycalm/harness-bridge/codex/provider";
import type { DelegateInput } from "@applycalm/harness-bridge/tools/helpers";
import { recipientUsed } from "../shared/helper-recipient.ts";
import { type CustomModel, withCustom } from "../shared/custom-models.ts";
import { providerLabel } from "./cv-import-run.ts";
import { hiddenOf } from "../shared/menu-models.ts";
import { cliOf, type Settings } from "../shared/settings.ts";
import { settingsSetup } from "../shared/setups.ts";
import { toolSetupOf } from "../shared/tool-setup.ts";
import { choiceOf, type HarnessId, harnessOf, type RunAgent, shownAgent } from "./run-agent.ts";

/** A model as a pick names it, such as `claude/opus`, and the levels its provider says it takes. */
export interface HelperModel {
  readonly id: string;
  readonly efforts: readonly string[];
  /** The one the provider runs when a run names none. */
  readonly own?: boolean;
  /** Typed by the person, so the menu always has it. */
  readonly typed?: boolean;
}

export interface TargetSources {
  readonly settings: () => Settings;
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  /** The providers whose own command line tool is on this computer. */
  readonly cliFound: () => readonly CliProvider[];
  /** What the provider offers now. It fails while its tool is missing or signed out. */
  readonly models: (provider: HarnessId, account: string | null) => Promise<readonly HelperModel[]>;
}

export interface Refused {
  readonly refused: string;
}
export type AskedTarget = Pick<DelegateInput, "harness" | "model" | "effort">;

/** Who gets what a helper on `agent` is told. */
export const recipientOf = (agent: RunAgent) => recipientUsed(shownAgent(agent));

/** Who gets what a helper is told: the name a yes is kept by, and the place a Codex sends to. */
export interface Recipient {
  readonly to: string;
  /** As the question about the provider of a whole account shows it, or null for OpenAI itself. */
  readonly place?: string | null;
}

/**
 * Who gets it from a provider's own tool, where `mark` stands for what is typed for the tool. A
 * variable, a folder or a program can lead to another address, so a yes ends as any of it changes.
 */
export const typedRecipient = (agent: RunAgent, mark: string): Recipient => ({
  to: mark === "" ? recipientOf(agent) : `${recipientOf(agent)}@${mark}`,
});

const isElsewhere = ({ name, address, backend }: Provider): boolean =>
  name !== null || address !== null || backend !== undefined;

/**
 * Who gets it from a Codex that sends its runs to `provider`, OpenAI when that names no other. One
 * account's settings can name another place at any time, so a yes to a Codex names the place too.
 */
export function destinationOf(agent: RunAgent, provider: Provider | undefined): string {
  const place = provider && isElsewhere(provider) ? (provider.hash ?? "unknown") : "openai";
  return `${recipientOf(agent)}@${place}`;
}

/** The same, with the place in words the person reads. */
export const codexRecipient = (agent: RunAgent, provider: Provider | undefined): Recipient => ({
  to: destinationOf(agent, provider),
  place: provider && isElsewhere(provider) ? providerLabel(provider) : null,
});

/** The providers of the agent menu, as the message box of an application on `parent` offers them. */
function menuOf({ settings, cliFound }: TargetSources, parent: RunAgent): HarnessId[] {
  const saved = settings();
  const { offMenu = [], piInPicker, piModel, directInPicker, openCode, cliModel } = saved;
  const own = harnessOf(parent);
  const named = piModel !== undefined || openCode !== undefined || cliModel !== undefined;
  const used = (id: HarnessId) => own === id || (id === "codex" ? !named : cliOf(cliModel) === id);
  return [
    ...(!offMenu.includes("codex") || used("codex") ? ["codex" as const] : []),
    ...cliFound().filter((id) => !offMenu.includes(id) || used(id)),
    ...(directInPicker || openCode || own === "opencode" ? ["opencode" as const] : []),
    ...(piInPicker || piModel || own === "pi" ? ["pi" as const] : []),
  ];
}

/** The model as the agent names it: a provider's own tool knows no `claude/` before it. */
const nameIn = (provider: HarnessId, id: string) =>
  isCliProvider(provider) && id.startsWith(`${provider}/`) ? id.slice(provider.length + 1) : id;

function choiceFor(
  provider: HarnessId,
  account: string | null,
  { model, effort }: { readonly model: string | null; readonly effort: string | null },
): AgentChoice {
  const pick = { account, model: null, effort, serviceTier: null };
  if (model === null || provider === "codex") return { ...pick, model };
  if (provider === "pi") return { ...pick, piModel: model };
  return provider === "opencode" ? { ...pick, openCodeModel: model } : { ...pick, cliModel: model };
}

const quoted = (word: string) => JSON.stringify(word);

/** The models of the menu: those the person hid are left out, unless Settings or `parent` run one. */
function shownOf(
  models: readonly HelperModel[],
  provider: HarnessId,
  saved: Settings,
  parent: RunAgent,
): readonly HelperModel[] {
  const source = provider === "opencode" ? "openCode" : provider;
  const entry = saved.menuModels?.find((one) => one.source === source);
  if (entry === undefined) return models;
  const defaults = [saved.codexModel, saved.piModel, saved.openCode?.model, saved.cliModel];
  const ids = models.map(({ id }) => id);
  const typed = models.filter((model) => model.typed).map(({ id }) => id);
  const staying = [parent.model, ...defaults, ...typed];
  const hidden = hiddenOf(ids, entry, (id) => staying.includes(id));
  return models.filter(({ id }) => !hidden.includes(id));
}

/**
 * What the provider offers now, and after it the models the person typed for the same setup. An
 * empty list says that nobody is signed in, and no typed model changes that.
 */
async function offeredOn(
  { models }: TargetSources,
  provider: HarnessId,
  account: string | null,
  custom: readonly CustomModel[] = [],
): Promise<readonly HelperModel[]> {
  const listed = await models(provider, account);
  if (listed.length === 0) return listed;
  return withCustom(provider, listed, custom, ({ id }) => ({ id, efforts: [], typed: true }));
}

/** The agent a helper of `parent` runs on when its agent names `asked`, or why it may not. */
export async function helperTarget(
  sources: TargetSources,
  parent: RunAgent,
  asked: AskedTarget,
): Promise<RunAgent | Refused> {
  const own = harnessOf(parent);
  const menu = menuOf(sources, parent);
  const provider = menu.find((id) => id === (asked.harness ?? own));
  if (provider === undefined)
    return {
      refused: `${quoted(asked.harness ?? own)} is not a harness you can use. Use one of: ${menu.join(", ")}. Leave it out to use your own, ${own}.`,
    };
  const saved = sources.settings();
  const account = provider === own ? parent.account : settingsSetup(saved, provider);
  let offered: readonly HelperModel[];
  try {
    const { models: custom } = toolSetupOf(saved, account ?? provider);
    offered = await offeredOn(sources, provider, account, custom);
  } catch {
    return {
      refused: `${provider} is not ready on this computer now. Name another harness, or leave it out to use your own, ${own}.`,
    };
  }
  const models = shownOf(offered, provider, saved, parent);
  const names = models.map(({ id }) => nameIn(provider, id)).join(", ");
  const same = provider === own;
  const model = models.find(({ id }) => id === asked.model || nameIn(provider, id) === asked.model);
  if (asked.model !== undefined && model === undefined)
    return {
      refused: `${provider} offers you no model ${quoted(asked.model)}. Use one of: ${names}.`,
    };
  const id = model?.id ?? (same ? parent.model : null);
  if (id === null && provider !== "codex")
    return { refused: `Name a model of ${provider} too. Use one of: ${names}.` };
  const keeps = same && id === parent.model;
  if (asked.effort === undefined && keeps) return parent;
  const { efforts = [] } = offered.find((one) => (id === null ? one.own : one.id === id)) ?? {};
  if (asked.effort !== undefined && !efforts.includes(asked.effort))
    return {
      refused:
        efforts.length === 0
          ? "That model takes no reasoning level. Leave effort out."
          : `That model has no level ${quoted(asked.effort)}. Use one of: ${efforts.join(", ")}.`,
    };
  const effort = asked.effort ?? null;
  if (keeps) return sources.agentOf({ ...choiceOf(parent), effort });
  return sources.agentOf(choiceFor(provider, account, { model: id, effort }));
}
