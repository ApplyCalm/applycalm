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
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";

/** How long a list of models is good for, as T3 Code checks its providers every five minutes. */
const GOOD_MS = 5 * 60_000;

export interface CliServices {
  readonly searchRoots: SearchRoots;
  readonly codexEnv: Readonly<Record<string, string>>;
  readonly runsDir: string;
}

export function cliSetup(
  provider: CliProvider,
  { searchRoots, codexEnv }: Pick<CliServices, "searchRoots" | "codexEnv">,
): CliSetup | undefined {
  const found = findTool(PROVIDERS[provider], searchRoots, null);
  return found ? { program: found.path, env: codexEnv } : undefined;
}

const STATES = { missing: "missing", "sign-in": "signedOut" } as const;

const stateOf = (step: string) =>
  step === "missing" || step === "sign-in" ? STATES[step] : ("failed" as const);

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

  const ask = async (provider: CliProvider, services: CliServices, signal: AbortSignal) => {
    const told = known?.asking(provider);
    const check = inspectCli(provider, cliSetup(provider, services), services.runsDir);
    const answer = await Effect.runPromise(Effect.result(check), { signal });
    const failed = Result.isFailure(answer) ? stateOf(answer.failure.step) : "failed";
    const models = Result.isSuccess(answer) ? answer.success.filter(isCliModel) : [];
    const catalog: CliCatalog = { state: models.length > 0 ? "models" : failed, models };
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
    const next = ask(provider, services, signal).finally(() => pending.delete(provider));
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
    found: (services: CliServices) =>
      cliProviders.filter((provider) => cliSetup(provider, services) !== undefined),
    /** Whether the last answer of its provider lists `model`. */
    listed: (model: string) => last(model) !== undefined,
    /** The reasoning levels it says `model` takes, or undefined while nothing has said. */
    levels: (model: string) => last(model)?.reasoningEfforts,
  };
}

export type CliCatalogs = ReturnType<typeof cliCatalog>;
