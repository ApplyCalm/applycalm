import { Effect } from "effect";
import { inspectPi } from "@applycalm/harness-bridge/pi/harness";
import { parsePiModels } from "../shared/settings.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { piInstallation, type SearchRoots } from "./provider-find.ts";

interface PiServices {
  readonly searchRoots: SearchRoots;
  readonly piKeys: Readonly<Record<string, string>>;
  readonly runsDir: string;
}

export function piCatalog() {
  let pending: AbortController | undefined;
  // A finished check can leave no levels. Until it finishes, a pick must not erase saved effort.
  let levels: ReadonlyMap<string, readonly string[]> | undefined;
  function retire() {
    pending?.abort();
    pending = undefined;
    levels = undefined;
  }

  async function read(services: PiServices, closed: AbortSignal, mode?: "refresh" | "retire") {
    if (mode === "retire") {
      retire();
      return [];
    }
    // A standalone probe can miss Pi while a job still uses its warm menu.
    if (mode === "refresh") retire();
    else pending?.abort();
    const setup = piInstallation(PROVIDERS.pi, services.searchRoots);
    if (!setup) {
      if (mode === "refresh") levels = new Map();
      throw new Error("Pi is missing");
    }
    levels = undefined;
    pending = new AbortController();
    const signal = AbortSignal.any([closed, pending.signal]);
    try {
      const check = inspectPi(setup, services.piKeys, services.runsDir);
      const models = parsePiModels(await Effect.runPromise(check, { signal }));
      signal.throwIfAborted();
      levels = new Map(models.map((model) => [model.id, model.reasoningEfforts]));
      return models;
    } finally {
      if (!signal.aborted) {
        pending = undefined;
        levels ??= new Map();
      }
    }
  }
  return { read, retire, levels: () => levels };
}

export type PiCatalog = ReturnType<typeof piCatalog>;
