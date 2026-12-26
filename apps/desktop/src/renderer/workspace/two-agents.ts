// The two agents of "Tailor with two models", as the dialog's pickers change them, and the model each
// of them runs.
import type { Agent } from "../../shared/job.ts";
import type { KnownProviders } from "../../shared/known-providers.ts";
import { providerOf, type ToolKey } from "../../shared/providers.ts";
import { knownCli, knownCodex, knownOpenCode, knownPi } from "../known-providers.ts";
import { shownModel } from "../settings/providers/provider-words.ts";

const NO_PARTS = { account: null, model: null, effort: null, serviceTier: null };

/** The part of an agent that names its model. */
export type Runs = Pick<Agent, "pi" | "openCode" | "cli" | "account" | "model">;

export const isTool = ({ pi, openCode, cli }: Partial<Runs>): boolean =>
  pi === true || openCode === true || cli !== undefined;

/** `agent` with the part the person picked. Only Codex keeps the parts the pick leaves out. */
export const withPick = (agent: Agent, change: Partial<Agent>): Agent =>
  isTool(agent) || isTool(change) ? { ...NO_PARTS, ...change } : { ...agent, ...change };

/** The key Settings keeps the account `agent` runs on by. */
export const setupKey = (agent: Runs): ToolKey => agent.account ?? providerOf(agent);

function toolModels(known: KnownProviders, agent: Runs) {
  const key = setupKey(agent);
  if (agent.cli) return knownCli(known, key)?.models;
  return agent.pi ? knownPi(known, key) : knownOpenCode(known, key);
}

interface ModelNamed {
  /** One id for a model, whichever account runs it, or null while nobody told which one runs. */
  readonly id: string | null;
  readonly name: string | null;
}

/**
 * The model `agent` runs, also one its account picks itself, by its name in the last list read, or
 * else by the name the person gave a model they typed.
 */
export function modelNamed(known: KnownProviders, agent: Runs, given?: string): ModelNamed {
  const { model } = agent;
  if (isTool(agent)) {
    const listed = toolModels(known, agent)?.find(({ id }) => id === model);
    return { id: model, name: listed?.name ?? given ?? shownModel(agent) };
  }
  const codex = knownCodex(known, agent.account);
  const id = model ?? codex?.ownModel ?? null;
  if (id === null) return { id, name: null };
  const listed = codex?.models.find((each) => each.id === id);
  // Pi and OpenCode name a model of OpenAI's this way.
  return { id: `openai/${id}`, name: listed?.displayName ?? given ?? id };
}

/**
 * The model a past run of `agent` used, or null where it ran on its account's own. No run keeps
 * which one that was, and what the account picks today may be another.
 */
export const modelRan = (known: KnownProviders, agent: Runs, given?: string): string | null =>
  !isTool(agent) && agent.model === null ? null : modelNamed(known, agent, given).name;

/** Whether both run one model, so there is nothing to compare. */
export function sameModel(known: KnownProviders, one: Runs, two: Runs): boolean {
  const [first, second] = [modelNamed(known, one).id, modelNamed(known, two).id];
  if (first !== second) return false;
  if (first !== null) return true;
  return one.cli === two.cli && one.pi === two.pi && one.openCode === two.openCode;
}
