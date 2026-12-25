// The providers whose own command line tool ApplyCalm runs: which are on this computer, and the models
// each offers the person who is signed in.
import { inspectCli } from "@applycalm/harness-bridge/cli/harness";
import {
  type CliProvider,
  cliProviders,
  type CliSetup,
} from "@applycalm/harness-bridge/cli/provider";
import { Effect, Result } from "effect";
import { type CliCatalog, type CliRead, cliOf, isCliModel } from "../shared/settings.ts";
import type { KnownStore } from "./known-providers.ts";
import type { OwnTools } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";
import { SecretUnreadable } from "./tool-secrets.ts";

/** How long a list of models is good for, as T3 Code checks its providers every five minutes. */
const GOOD_MS = 5 * 60_000;

export interface CliServices {
  readonly searchRoots: SearchRoots;
  readonly tools: Pick<OwnTools, "path" | "placed" | "typed">;
  readonly runsDir: string;
}

type Place = Pick<CliServices, "searchRoots" | "tools">;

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
export async function askedOnce(provider: CliProvider, services: CliServices, signal: AbortSignal) {
  try {
    const check = inspectCli(provider, cliSetup(provider, services), services.runsDir);
    const answer = await Effect.runPromise(Effect.result(check), { signal });
    return Result.isSuccess(answer)
      ? { state: "failed" as const, models: answer.success.filter(isCliModel) }
      : { state: stateOf(answer.failure.step), models: [] };
  } catch (error) {
    // The provider's page says which value it is.
    if (error instanceof SecretUnreadable) return { state: "failed" as const, models: [] };
    throw error;
  }
}

const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    signal.addEventListener("abort", () => resolve(), { once: true });
  });

export function cliCatalog(now: () => number = Date.now, known?: KnownStore) {
  const kept = new Map<CliProvider, { readonly at: number; readonly catalog: CliCatalog }>();
  // The page lists these from its first frame, so a pick from them holds. The next read asks anew.
  for (const entry of known?.now() ?? [])
    if (entry.kind === "cli")
      kept.set(entry.provider, { at: Number.NEGATIVE_INFINITY, catalog: entry.catalog });
  const pending = new Map<CliProvider, Promise<CliCatalog>>();
  const rounds = new Map<CliProvider, number>();

  const ask = async (provider: CliProvider, services: CliServices, signal: AbortSignal) => {
    const told = known?.asking(provider);
    const round = rounds.get(provider);
    const { state, models } = await askedOnce(provider, services, signal);
    const catalog: CliCatalog = { state: models.length > 0 ? "models" : state, models };
    // An answer of the tool as it was set before says nothing about it now.
    if (rounds.get(provider) !== round) return catalog;
    kept.set(provider, { at: now(), catalog });
    // A failed list says nothing at the next start, as Pi's and OpenCode's.
    if (catalog.state === "failed") known?.forget(provider, "cli");
    else told?.({ kind: "cli", provider, catalog });
    return catalog;
  };

  /** The answer on its way, or a new one. */
  const joined = (services: CliServices, signal: AbortSignal, provider: CliProvider) => {
    const running = pending.get(provider);
    if (running) return running;
    const next = ask(provider, services, signal).finally(() => {
      if (pending.get(provider) === next) pending.delete(provider);
    });
    pending.set(provider, next);
    return next;
  };

  /** Asks the tool now, after any answer still on its way, which may be from before a sign-in. */
  const recheck = async (services: CliServices, signal: AbortSignal, provider: CliProvider) => {
    await Promise.race([Promise.allSettled([pending.get(provider)]), aborted(signal)]);
    signal.throwIfAborted();
    return joined(services, signal, provider);
  };

  const read = (services: CliServices, signal: AbortSignal, { provider, fresh }: CliRead) => {
    if (fresh) return recheck(services, signal, provider);
    const last = kept.get(provider);
    return last?.catalog.state === "models" && now() - last.at < GOOD_MS
      ? Promise.resolve(last.catalog)
      : joined(services, signal, provider);
  };

  /** `model` in the last answer of its provider. */
  const last = (model: string) => {
    const provider = cliOf(model);
    const models = provider && kept.get(provider)?.catalog.models;
    return models?.find(({ id }) => id === model);
  };

  return {
    read,
    recheck,
    /** The person set the tool up anew, so the next read asks it, and not one still on its way. */
    setAnew: (provider: CliProvider) => {
      rounds.set(provider, (rounds.get(provider) ?? 0) + 1);
      pending.delete(provider);
      const before = kept.get(provider);
      if (before) kept.set(provider, { ...before, at: Number.NEGATIVE_INFINITY });
    },
    found: (services: CliServices) =>
      cliProviders.filter((provider) => programOf(provider, services) !== undefined),
    /** Whether the last answer of its provider lists `model`. */
    listed: (model: string) => last(model) !== undefined,
    /** The reasoning levels it says `model` takes, or undefined while nothing has said. */
    levels: (model: string) => last(model)?.reasoningEfforts,
  };
}

export type CliCatalogs = ReturnType<typeof cliCatalog>;
