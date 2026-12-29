// The providers whose own command line tool ApplyCalm runs: which are on this computer, and the models
// each offers the person who is signed in.
import { inspectCli } from "@applycalm/harness-bridge/cli/harness";
import {
  type CliProvider,
  cliProviders,
  type CliSetup,
} from "@applycalm/harness-bridge/cli/provider";
import { Effect, Result } from "effect";
import { providerOfKey, type ToolKey } from "../shared/providers.ts";
import {
  type CliCatalog,
  type CliRead,
  cliOf,
  isCliModel,
  type Settings,
} from "../shared/settings.ts";
import { setupsOf } from "../shared/setups.ts";
import type { KnownStore } from "./known-providers.ts";
import { AccountRemoved } from "./codex-accounts.ts";
import type { ToolReading } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";
import { SecretUnreadable } from "./tool-secrets.ts";

/** How long a list of models is good for, as T3 Code checks its providers every five minutes. */
const GOOD_MS = 5 * 60_000;

interface Place {
  readonly searchRoots: SearchRoots;
  /** Read through the setup that is meant. */
  readonly tools: Pick<ToolReading, "path" | "placed" | "typed">;
}
export interface CliServices {
  readonly searchRoots: SearchRoots;
  readonly tools: Pick<ToolReading, "for">;
  readonly runsDir: string;
}

const programOf = (provider: CliProvider, { searchRoots, tools }: Place) =>
  findTool(PROVIDERS[provider], searchRoots, tools.path(provider))?.path;

/** The tool each start runs, in the folder the person named, with what they typed for it. */
export function cliSetup(provider: CliProvider, place: Place): CliSetup | undefined {
  const program = programOf(provider, place);
  const { tools } = place;
  return program === undefined
    ? undefined
    : { program, env: tools.placed(provider), typed: tools.typed(provider) };
}

const STATES = { missing: "missing", "sign-in": "signedOut" } as const;

const stateOf = (step: string) =>
  step === "missing" || step === "sign-in" ? STATES[step] : ("failed" as const);

/** The models the tool lists, or why it lists none. */
export async function askedOnce(
  provider: CliProvider,
  services: Place & Pick<CliServices, "runsDir">,
  signal: AbortSignal,
) {
  try {
    const check = inspectCli(provider, cliSetup(provider, services), services.runsDir);
    const answer = await Effect.runPromise(Effect.result(check), { signal });
    return Result.isSuccess(answer)
      ? { state: "failed" as const, models: answer.success.filter(isCliModel) }
      : { state: stateOf(answer.failure.step), models: [] };
  } catch (error) {
    // The provider's page says which value it is. The page of a removed setup goes with it.
    if (error instanceof SecretUnreadable || error instanceof AccountRemoved)
      return { state: "failed" as const, models: [] };
    throw error;
  }
}

/** Waits until `answer` came or failed, or `signal` aborts, which lives as long as the window. */
async function overOr(signal: AbortSignal, answer: Promise<unknown>): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  const stop = () => resolve();
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();
  try {
    await Promise.race([Promise.allSettled([answer]), promise]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

/** Whose list is asked for: a provider's own, or that of a setup the person added. */
interface Asked {
  readonly provider: CliProvider;
  readonly account?: string | null | undefined;
}
const keyIn = ({ provider, account }: Asked): ToolKey => account ?? provider;

/** The providers one of whose setups has its tool on this computer. */
const found = ({ searchRoots, tools }: CliServices, settings: Settings) =>
  cliProviders.filter((provider) =>
    [null, ...setupsOf(settings, provider).map(({ id }) => id)].some(
      (account) => programOf(provider, { searchRoots, tools: tools.for(account) }) !== undefined,
    ),
  );

type Kept = Map<ToolKey, { readonly at: number; readonly catalog: CliCatalog }>;

/** The last answers, each by the key of its setup. */
function firstKept(known: KnownStore | undefined): Kept {
  const kept: Kept = new Map();
  // The page lists these from its first frame, so a pick from them holds. The next read asks anew.
  for (const entry of known?.now() ?? [])
    if (entry.kind === "cli")
      kept.set(keyIn(entry), { at: Number.NEGATIVE_INFINITY, catalog: entry.catalog });
  return kept;
}

/** What the last answers say of a model. */
function lastIn(kept: Kept) {
  /** `model` in the last answer of its provider's setup `account`, or of its own for null. */
  const last = (model: string, account: string | null) => {
    const provider = cliOf(model);
    const models = provider && kept.get(account ?? provider)?.catalog.models;
    return models?.find(({ id }) => id === model);
  };
  return {
    /** Whether the last answer of that setup of its provider lists `model`. */
    listed: (model: string, account: string | null = null) => last(model, account) !== undefined,
    /** The reasoning levels it says `model` takes, or undefined while nothing has said. */
    levels: (model: string, account: string | null = null) =>
      last(model, account)?.reasoningEfforts,
  };
}

export function cliCatalog(now: () => number = Date.now, known?: KnownStore) {
  const kept = firstKept(known);
  const pending = new Map<ToolKey, Promise<CliCatalog>>();
  const rounds = new Map<ToolKey, number>();

  const ask = async (asked: Asked, services: CliServices, signal: AbortSignal) => {
    const { provider, account = null } = asked;
    const key = keyIn(asked);
    const told = known?.asking(provider, account);
    const round = rounds.get(key);
    const through = { ...services, tools: services.tools.for(account) };
    const { state, models } = await askedOnce(provider, through, signal);
    const catalog: CliCatalog = { state: models.length > 0 ? "models" : state, models };
    // An answer of the tool as it was set before says nothing about it now.
    if (rounds.get(key) !== round) return catalog;
    kept.set(key, { at: now(), catalog });
    // A failed list says nothing at the next start, as Pi's and OpenCode's.
    if (catalog.state === "failed") known?.forget(key, "cli");
    else told?.({ kind: "cli", provider, ...(account === null ? {} : { account }), catalog });
    return catalog;
  };

  /** The answer on its way, or a new one. */
  const joined = (services: CliServices, signal: AbortSignal, asked: Asked) => {
    const key = keyIn(asked);
    const running = pending.get(key);
    if (running) return running;
    const next = ask(asked, services, signal).finally(() => {
      if (pending.get(key) === next) pending.delete(key);
    });
    pending.set(key, next);
    return next;
  };

  /** Asks the tool now, after any answer still on its way, which may be from before a sign-in. */
  const recheck = async (services: CliServices, signal: AbortSignal, asked: Asked) => {
    const running = pending.get(keyIn(asked));
    if (running) await overOr(signal, running);
    signal.throwIfAborted();
    return joined(services, signal, asked);
  };

  const read = (services: CliServices, signal: AbortSignal, { fresh, ...asked }: CliRead) => {
    if (fresh) return recheck(services, signal, asked);
    const last = kept.get(keyIn(asked));
    return last?.catalog.state === "models" && now() - last.at < GOOD_MS
      ? Promise.resolve(last.catalog)
      : joined(services, signal, asked);
  };

  /** The next read of the setup of `key` asks the tool, and no answer still on its way counts. */
  const forget = (key: ToolKey) => {
    rounds.set(key, (rounds.get(key) ?? 0) + 1);
    pending.delete(key);
    const before = kept.get(key);
    if (before) kept.set(key, { ...before, at: Number.NEGATIVE_INFINITY });
  };

  return {
    read,
    recheck,
    forget,
    /** The person set the tool up anew, so the next read asks it, and not one still on its way. */
    setAnew: (changed: ToolKey) => {
      // A setup with no path of its own runs its provider's tool.
      const others = [...kept.keys(), ...pending.keys()];
      const following = others.filter((key) => providerOfKey(key) === changed);
      for (const key of new Set([changed, ...following])) forget(key);
    },
    found,
    ...lastIn(kept),
  };
}

export type CliCatalogs = ReturnType<typeof cliCatalog>;
