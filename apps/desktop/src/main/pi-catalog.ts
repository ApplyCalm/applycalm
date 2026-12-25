import { Effect } from "effect";
import { inspectPi } from "@applycalm/harness-bridge/pi/harness";
import { parsePiModels, type PiModels } from "../shared/settings.ts";
import type { KnownStore } from "./known-providers.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { piInstallation, type SearchRoots } from "./provider-find.ts";

interface PiServices {
  readonly searchRoots: SearchRoots;
  readonly piKeys: Readonly<Record<string, string>>;
  readonly runsDir: string;
}

/** Why a read ended that the page still waits for. */
const REPLACED = new Error("Another check of Pi took this one's place");

/**
 * Answers a read with `ask`. One that a scan cuts short asks again, and one that a newer read
 * replaced waits for that read's answer.
 */
function newestRead() {
  let newest: Promise<PiModels> | undefined;
  return (ask: () => Promise<PiModels>) => {
    const answer = async (): Promise<PiModels> => {
      try {
        return await ask();
      } catch (error) {
        if (error !== REPLACED) throw error;
        return newest === mine || !newest ? answer() : newest;
      }
    };
    const mine = answer();
    newest = mine;
    return mine;
  };
}

export function piCatalog(known?: KnownStore) {
  let pending: AbortController | undefined;
  const newest = newestRead();
  // A finished check can leave no levels. Until it finishes, a pick must not erase saved effort.
  let levels: ReadonlyMap<string, readonly string[]> | undefined;
  function end(why?: Error) {
    pending?.abort(why);
    pending = undefined;
    levels = undefined;
  }

  async function ask(services: PiServices, closed: AbortSignal, refresh: boolean) {
    const setup = piInstallation(PROVIDERS.pi, services.searchRoots);
    if (!setup) {
      // A standalone probe can miss Pi while a job still uses its warm menu.
      if (refresh) levels = new Map();
      throw new Error("Pi is missing");
    }
    levels = undefined;
    pending = new AbortController();
    const signal = AbortSignal.any([closed, pending.signal]);
    const told = known?.asking("pi");
    try {
      const check = inspectPi(setup, services.piKeys, services.runsDir);
      const models = parsePiModels(await Effect.runPromise(check, { signal }));
      signal.throwIfAborted();
      levels = new Map(models.map((model) => [model.id, model.reasoningEfforts]));
      told?.({ kind: "pi", models });
      return models;
    } catch (error) {
      // A check a newer one replaced says nothing about the last list.
      if (!signal.aborted) known?.forget("pi", "pi");
      throw signal.reason === REPLACED ? REPLACED : error;
    } finally {
      if (!signal.aborted) {
        pending = undefined;
        levels ??= new Map();
      }
    }
  }

  function read(services: PiServices, closed: AbortSignal, mode?: "refresh" | "retire") {
    if (mode === "retire") {
      end();
      return Promise.resolve([]);
    }
    if (mode === "refresh") end(REPLACED);
    else pending?.abort(REPLACED);
    return newest(() => ask(services, closed, mode === "refresh"));
  }

  return {
    read,
    /** Ends the read of a page that is gone. */
    retire: () => end(),
    /** Begins a read under way again, as the tools are looked for anew. */
    renew: () => end(REPLACED),
    levels: () => levels,
  };
}

export type PiCatalog = ReturnType<typeof piCatalog>;
