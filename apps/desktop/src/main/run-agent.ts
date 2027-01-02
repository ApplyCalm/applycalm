// An explicit Workspace pick stays with the application when the default harness changes.
import {
  type CliProvider,
  cliSearches,
  isCliProvider,
} from "@applycalm/harness-bridge/cli/provider";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { sameFallback } from "../shared/fallback.ts";
import type { ImportRan } from "../shared/import-state.ts";
import type { Agent } from "../shared/job.ts";
import { cliOf, type Settings, type OpenCodeChoice } from "../shared/settings.ts";
import { setupNamed } from "../shared/setups.ts";
import { providerOfKey } from "../shared/providers.ts";
import {
  AccountFolderChanged,
  AccountRemoved,
  accountUse,
  CodexHomeChanged,
  homeOutside,
} from "./codex-accounts.ts";
import { providerForTurn, saveForTurn, type TurnStop } from "./codex-provider.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import type { PickedCodex } from "./import-harness.ts";

/** What one turn runs with, read once as it starts, so a pick made during it waits for the next. */
export interface RunAgent {
  readonly piModel?: string;
  readonly openCode?: OpenCodeChoice;
  /** The provider with its own command line tool and the model, such as `claude/opus`. */
  readonly cliModel?: string;
  /** The account or setup the person added, or null for the provider's own. */
  readonly account: string | null;
  /** Whether the person removed the picked account. No turn starts with it, or with another. */
  readonly removed?: true;
  /** The account's name as the person last saved it, or null for the provider's own. */
  readonly name: string | null;
  readonly home: string | undefined;
  /** Where the provider confirmed for this account is kept. */
  readonly providerFile: string;
  /** Each null is Codex's own for the account. */
  readonly model: string | null;
  readonly effort: string | null;
  readonly serviceTier: string | null;
}

const kept = (value: string | null | undefined): string | null => {
  const clean = value?.trim() ?? "";
  return clean === "" ? null : clean;
};

/** Settings' pick: the account runs use, and the model, effort and speed saved. */
const settingsPick = (settings: Settings): AgentChoice => ({
  account: settings.codexAccount ?? null,
  model: settings.codexModel ?? null,
  effort: settings.codexEffort ?? null,
  serviceTier: settings.codexServiceTier ?? null,
});

/** The setup of `provider` a turn runs with, `picked`'s or Settings', and what the person named it. */
function setupFor(settings: Settings, provider: HarnessId, picked: AgentChoice | undefined) {
  const asked = (picked === undefined ? settings.agentSetup : picked.account) ?? null;
  const setup =
    asked !== null && providerOfKey(asked) === provider ? setupNamed(settings, asked) : undefined;
  if (setup) return { account: setup.id, name: setup.name };
  // Settings lose a removed setup with it, and only a pick still names one.
  const gone = picked !== undefined && asked !== null;
  return { account: gone ? asked : null, name: null, ...(gone ? { removed: true as const } : {}) };
}

/**
 * The agent a turn runs with: `picked`, or Settings' while there is no pick. A picked account the
 * person has removed since stays the pick, and its turn ends before it starts, as nobody named who
 * gets the details instead. Settings' model holds for every account.
 */
export function runAgent(
  data: string,
  settings: Settings,
  picked: AgentChoice | undefined,
): RunAgent {
  const openCode =
    picked === undefined
      ? settings.openCode
      : picked.openCodeModel === undefined
        ? undefined
        : { source: "direct" as const, model: picked.openCodeModel };
  const saved = settings.piEffort ?? settings.openCode?.effort ?? settings.cliEffort ?? null;
  const piModel = picked === undefined ? settings.piModel : picked.piModel;
  const cliModel = picked === undefined ? settings.cliModel : picked.cliModel;
  if (piModel || openCode || cliModel) {
    return {
      ...(piModel ? { piModel } : {}),
      ...(openCode ? { openCode: { source: openCode.source, model: openCode.model } } : {}),
      ...(cliModel ? { cliModel } : {}),
      ...setupFor(settings, harnessOf({ piModel, openCode, cliModel }), picked),
      home: undefined,
      providerFile: accountUse(data, settings, null).providerFile,
      model: piModel ?? openCode?.model ?? cliModel ?? null,
      // Settings keep one agent, so only the level of its own model can be saved.
      effort: picked === undefined ? saved : picked.effort,
      serviceTier: null,
    } satisfies RunAgent;
  }
  const pick = picked ?? settingsPick(settings);
  const account = (settings.codexAccounts ?? []).find(({ id }) => id === pick.account);
  const gone = picked !== undefined && pick.account !== null && account === undefined;
  const use = accountUse(data, settings, account?.id ?? null);
  return {
    account: gone ? pick.account : use.id,
    ...(gone ? { removed: true } : {}),
    name: account?.name ?? null,
    home: use.home,
    providerFile: use.providerFile,
    model: kept(pick.model),
    effort: kept(pick.effort),
    serviceTier: kept(pick.serviceTier),
  };
}

/** An agent a page shows, as an application keeps its pick. */
export function choiceOfShown({ pi, openCode, cli, model, ...rest }: Agent): AgentChoice {
  if (model === null || !(pi || openCode || cli)) return { ...rest, model };
  const tool = { ...rest, model: null };
  if (pi) return { ...tool, piModel: model };
  return openCode ? { ...tool, openCodeModel: model } : { ...tool, cliModel: model };
}

/** The pick that runs as `agent` does, whatever Settings names later. */
export const choiceOf = (agent: RunAgent): AgentChoice => ({
  account: agent.account,
  model: agent.piModel || agent.openCode || agent.cliModel ? null : agent.model,
  effort: agent.effort,
  serviceTier: agent.serviceTier,
  ...(agent.piModel ? { piModel: agent.piModel } : {}),
  ...(agent.openCode ? { openCodeModel: agent.openCode.model } : {}),
  ...(agent.cliModel ? { cliModel: agent.cliModel } : {}),
});

export type HarnessId = "codex" | "opencode" | "pi" | CliProvider;

interface Named {
  readonly piModel?: string | undefined;
  readonly openCode?: OpenCodeChoice | undefined;
  readonly cliModel?: string | undefined;
}

export const harnessOf = (agent: Named): HarnessId =>
  agent.piModel ? "pi" : agent.openCode ? "opencode" : (cliOf(agent.cliModel) ?? "codex");

export const shownAgent = (agent: RunAgent) => {
  const cli = cliOf(agent.cliModel);
  return {
    account: agent.account,
    model: agent.model,
    effort: agent.effort,
    serviceTier: agent.serviceTier,
    ...(agent.piModel ? { pi: true as const } : {}),
    ...(agent.openCode ? { openCode: true as const } : {}),
    ...(cli ? { cli } : {}),
  };
};

/** Tells at each save of the settings whether they name another AI than before it. */
export function agentWatch(agent: () => RunAgent): () => boolean {
  let before = shownAgent(agent());
  return () => {
    const now = shownAgent(agent());
    const switched = !sameFallback(before, now);
    before = now;
    return switched;
  };
}

/** The agent as a page shows the pick, which says when its account was removed. */
export const pickedAgent = (agent: RunAgent) => ({
  ...shownAgent(agent),
  ...(agent.removed ? { removed: true as const } : {}),
});

/** Which provider and account `agent` is, for the words and the buttons of an import's failure. */
export function ranBy({ account, cliModel }: RunAgent): ImportRan {
  const cli = cliOf(cliModel);
  return { ...(account === null ? {} : { account }), ...(cli ? { cli } : {}) };
}

/** The agent as a run or a helper's row names it. */
export const namedAgent = (agent: RunAgent) => ({ ...shownAgent(agent), accountName: agent.name });

/** The run's record of the agent it started, which the feed compares with the run before. */
export const agentUsed = (agent: RunAgent) => ({
  kind: "agentUsed" as const,
  ...namedAgent(agent),
});

/** What the harness takes from the agent: its setup, its home, undefined for the person's own, and traits. */
export function setupOf(agent: RunAgent): PickedCodex {
  const own = {
    ...(agent.account === null ? {} : { account: agent.account }),
    ...(agent.effort === null ? {} : { effort: agent.effort }),
  };
  if (agent.piModel) return { piModel: agent.piModel, ...own };
  if (agent.openCode) return { openCode: agent.openCode, ...own };
  if (agent.cliModel) return { cliModel: agent.cliModel, ...own };
  return {
    home: agent.home,
    ...(agent.model === null ? {} : { model: agent.model }),
    ...own,
    ...(agent.serviceTier === null ? {} : { serviceTier: agent.serviceTier }),
  };
}

/** A provider a turn asked about, and the file of the account that turn ran with. */
export interface ProviderAsk {
  readonly provider: ConfirmedProvider;
  /** The account whose turn asked, or null for the person's own Codex. */
  readonly account: string | null;
  readonly file: string;
}

/** What a person's yes to a provider gives the next turn. */
export interface Agreed {
  /** What stopped the save of the provider, which ends the turn as one that read it would. */
  readonly unsaved?: TurnStop | undefined;
  /** The provider the yes covers for the next run alone, as ApplyCalm cannot tell its address. */
  readonly once?: ConfirmedProvider | undefined;
}

/**
 * Keeps the provider the person confirmed for the account whose turn asked, if one asked. An
 * account removed since keeps none, as its folder went with it, and the next turn asks again. A
 * save that meets a changed folder gives it back, for the next turn to end with, as ApplyCalm's
 * own for an account that names its Codex home. A yes for one run is kept in no file.
 */
export async function confirmAsk(
  ask: ProviderAsk | undefined,
  settings: Settings,
): Promise<Agreed> {
  if (ask === undefined) return {};
  const account = (settings.codexAccounts ?? []).find(({ id }) => id === ask.account);
  if (ask.account !== null && account === undefined) return {};
  if (ask.provider.service !== undefined) return { once: ask.provider };
  const use = { home: account?.home, providerFile: ask.file };
  return { unsaved: stopFor(use, await saveForTurn(ask.file, ask.provider)) };
}

/** The provider the person confirmed for a turn of `agent`, or what stops the turn. */
export async function confirmedFor(agent: RunAgent, once: ConfirmedProvider | undefined) {
  const saved = stopFor(agent, await providerForTurn(agent.providerFile));
  return saved instanceof Error ? saved : (once ?? saved);
}

/** A provider's read or save for a turn, where a named account's changed folder is ApplyCalm's own. */
export const stopFor = <T>(agent: Pick<RunAgent, "home" | "providerFile">, outcome: T) =>
  outcome instanceof CodexHomeChanged && homeOutside(agent) ? new AccountFolderChanged() : outcome;

/**
 * The Codex provider's file, or what a search was asked for with: the model, null for Codex's, and
 * the account, null for the provider's own. An entry of the line from before accounts names none.
 */
export type Recipient =
  | string
  | { readonly searchModel: string | null; readonly searchAccount?: string | null | undefined };

export function acceptsConfirmation(agent: RunAgent, recipient: Recipient | undefined) {
  if (recipient === undefined) return true;
  const harness = harnessOf(agent);
  if (typeof recipient === "string") return harness === "codex" && agent.providerFile === recipient;
  // Of the rest, only these can search the web for a job named in words.
  if (harness === "pi" || (isCliProvider(harness) && !cliSearches(harness))) return false;
  const { searchModel, searchAccount } = recipient;
  if (searchAccount !== undefined && agent.account !== searchAccount) return false;
  return (agent.openCode?.model ?? agent.cliModel ?? null) === searchModel;
}

/** What is known to stop a turn: its account that was removed, or its Codex provider's failed save. */
export function knownStop(agent: RunAgent, unsaved: TurnStop | undefined): TurnStop | undefined {
  if (agent.removed) return new AccountRemoved();
  return harnessOf(agent) === "codex" ? stopFor(agent, unsaved) : undefined;
}

/** What stops a turn before it starts: what is known by then, or a read that fails now. */
export async function providerStop(agent: RunAgent, unsaved: TurnStop | undefined) {
  const known = knownStop(agent, unsaved);
  if (known || harnessOf(agent) !== "codex") return known;
  const read = stopFor(agent, await providerForTurn(agent.providerFile));
  return read instanceof Error ? read : undefined;
}

/**
 * What a turn asks before it takes over: whether to start at all, and what stops it first. `claim`
 * runs just before the handover, so a start that stops first leaves every earlier one current.
 */
export interface HandoverChecks {
  readonly when?: () => boolean;
  /** Whether who asked still may, as a phone does until it is removed. The handover can take seconds. */
  readonly allowed?: (() => boolean) | undefined;
  readonly claim?: () => void;
  readonly stops?: (agent: RunAgent) => Promise<TurnStop | undefined>;
}

// A stale confirmation must leave other applications alone, and so must a turn that stops before
// it starts. The account can also change while the previous turn releases its tab and tools.
export async function agentAfterHandover(
  recipient: Recipient | undefined,
  read: () => Promise<RunAgent>,
  handover: () => Promise<void>,
  { when = () => true, allowed = () => true, claim, stops }: HandoverChecks = {},
): Promise<{ readonly agent: RunAgent; readonly stop?: TurnStop } | undefined> {
  const before = await read();
  if (!acceptsConfirmation(before, recipient)) return undefined;
  const stop = await stops?.(before);
  if (!allowed() || !when()) return undefined;
  if (stop) return { agent: before, stop };
  claim?.();
  await handover();
  const agent = await read();
  if (!allowed()) return undefined;
  return acceptsConfirmation(agent, recipient) ? { agent } : undefined;
}
