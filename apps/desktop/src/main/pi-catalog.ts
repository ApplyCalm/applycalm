import { Effect } from "effect";
import { inspectPi, type PiSetup } from "@applycalm/harness-bridge/pi/harness";
import { parsePiModels, type PiModels } from "../shared/settings.ts";
import type { KnownStore } from "./known-providers.ts";
import type { OwnTools } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, piInstallation, type SearchRoots } from "./provider-find.ts";
import { SecretUnreadable } from "./tool-secrets.ts";

interface PiPlace {
  readonly searchRoots: SearchRoots;
  readonly tools: Pick<OwnTools, "path" | "typed">;
}

interface PiServices extends PiPlace {
  readonly piKeys: Readonly<Record<string, string>>;
  readonly runsDir: string;
}

/** The Pi each start runs, with what the person typed for it. */
export function piSetup({ searchRoots, tools }: PiPlace): PiSetup | undefined {
  const found = findTool(PROVIDERS.pi, searchRoots, tools.path("pi"));
  const pi = piInstallation(PROVIDERS.pi, searchRoots, found);
  return pi && { ...pi, typed: tools.typed("pi") };
}

/** The Pi to ask. One whose saved value can't be read starts for nobody, so its last list goes. */
function readable(place: PiPlace, known?: KnownStore) {
  try {
    return piSetup(place);
  } catch (error) {
    if (!(error instanceof SecretUnreadable)) throw error;
    known?.forget("pi", "pi");
    return "unreadable";
  }
}

/** Why a read ended that the page still waits for. */
const REPLACED = new Error("Another check of Pi took this one's place");

const PAGE_GONE = new Error("The page that asked for Pi's models is gone");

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
  // Counts the pages that went, whose reads must not begin again.
  let gone = 0;
  const newest = newestRead();
  // A finished check can leave no levels. Until it finishes, a pick must not erase saved effort.
  let levels: ReadonlyMap<string, readonly string[]> | undefined;
  function end(why?: Error) {
    pending?.abort(why);
    pending = undefined;
    levels = undefined;
  }

  function retire() {
    gone += 1;
    end();
  }

  async function ask(services: PiServices, closed: AbortSignal, refresh: boolean) {
    const setup = readable(services, known);
    if (!setup || setup === "unreadable") {
      // A standalone probe can miss Pi while a job still uses its warm menu.
      if (refresh || setup) levels = new Map();
      throw new Error(setup ? "A saved value of Pi can't be read" : "Pi is missing");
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
      retire();
      return Promise.resolve([]);
    }
    if (mode === "refresh") end(REPLACED);
    else pending?.abort(REPLACED);
    const page = gone;
    return newest(() =>
      page === gone ? ask(services, closed, mode === "refresh") : Promise.reject(PAGE_GONE),
    );
  }

  return {
    read,
    /** Ends the read of a page that is gone. */
    retire,
    /** Begins a read under way again, as the tools are looked for anew. */
    renew: () => end(REPLACED),
    levels: () => levels,
  };
}

export type PiCatalog = ReturnType<typeof piCatalog>;
