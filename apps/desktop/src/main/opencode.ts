import { statSync } from "node:fs";
import { userInfo } from "node:os";
import { delimiter, join, parse } from "node:path";
import { Effect } from "effect";
import { inspectOpenCode, type Installation } from "@applycalm/harness-bridge/opencode/probe";
import {
  parseOpenCodeModels,
  type OpenCodeModels,
  type ModelSource,
  type OpenCodeRead,
} from "../shared/settings.ts";
import { isMissing } from "./file-errors.ts";
import type { KnownStore } from "./known-providers.ts";
import type { OwnTools } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";

// OpenCode gives these sources precedence over ApplyCalm's per-run permissions.
function managedFiles(platform: NodeJS.Platform) {
  if (platform === "darwin") {
    const directory = "/Library/Managed Preferences";
    const name = "ai.opencode.managed.plist";
    return [
      "/Library/Application Support/opencode",
      join(directory, name),
      join(directory, userInfo().username, name),
    ];
  }
  if (platform === "win32")
    return [
      join(parse(process.env["SystemRoot"] ?? process.execPath).root, "ProgramData", "opencode"),
    ];
  return ["/etc/opencode"];
}

function managed(path: string) {
  try {
    statSync(path);
    return true;
  } catch (error) {
    return !isMissing(error);
  }
}

interface OpenCodePlace {
  readonly searchRoots: SearchRoots;
  readonly tools: Pick<OwnTools, "path" | "home" | "typed">;
}

/** The OpenCode each start runs, with what the person typed for it. */
export function openCodeInstallation(
  { searchRoots: roots, tools }: OpenCodePlace,
  sources = managedFiles(roots.platform),
): Installation | undefined {
  if (sources.some(managed)) return undefined;
  const found = findTool(PROVIDERS.opencode, roots, tools.path("opencode"));
  const dataHome = tools.home("opencode") ?? roots.dataHome;
  return found
    ? {
        program: found.path,
        path: roots.pathDirs.join(delimiter),
        home: roots.home,
        ...(dataHome ? { dataHome } : {}),
        typed: tools.typed("opencode"),
      }
    : undefined;
}

interface OpenCodeServices extends OpenCodePlace {
  readonly runsDir: string;
  readonly deletionFailed: () => void;
  /** The direct models of the last list, each with its levels, or undefined when none were read. */
  readonly directModels: { ids?: ReadonlyMap<string, readonly string[] | undefined> };
  readonly known: KnownStore;
}

/** Asks OpenCode for the models of `source` now. */
export async function openCodeModels(
  services: Pick<OpenCodeServices, "searchRoots" | "tools" | "runsDir" | "deletionFailed">,
  source: ModelSource,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const setup = openCodeInstallation(services);
  if (!setup) throw new Error("OpenCode is missing");
  const check = inspectOpenCode(setup, services.runsDir, source, services.deletionFailed);
  return parseOpenCodeModels(await Effect.runPromise(check, { signal }));
}

export function openCodeReads(services: OpenCodeServices, signal: AbortSignal) {
  const pending = new Map<ModelSource, Promise<OpenCodeModels>>();
  const stale = new Set<ModelSource>();
  let detached = false;
  const invalidate = (reason?: "navigation") => {
    if (services.directModels.ids) services.directModels.ids = new Map();
    for (const source of pending.keys()) stale.add(source);
    // After reload the old page no longer hears focus events. Only the new page can
    // authorize a job choice, even if the previous page's check finishes successfully.
    if (reason === "navigation" && pending.has("direct")) detached = true;
  };
  const inspect = (source: ModelSource) => openCodeModels(services, source, signal);

  // Interrupting session/new can strand an OpenCode session. Let it finish, then recheck
  // before showing the list or allowing a job to save a model from it.
  const discover = async (source: ModelSource) => {
    const direct = source === "direct";
    if (direct) services.directModels.ids = new Map();
    try {
      while (true) {
        stale.delete(source);
        const told = services.known.asking("opencode");
        const result = await inspect(source).then(
          (models) => ({ models }),
          (error: unknown) => ({ error }),
        );
        signal.throwIfAborted();
        if (stale.has(source)) continue;
        if ("error" in result) throw result.error;
        if (direct) told({ kind: "openCode", models: result.models });
        if (direct && !detached)
          services.directModels.ids = new Map(
            result.models.map(({ id, reasoningEfforts }) => [id, reasoningEfforts]),
          );
        return result.models;
      }
    } catch (error) {
      if (direct) delete services.directModels.ids;
      if (direct && !signal.aborted) services.known.forget("opencode", "openCode");
      throw error;
    } finally {
      pending.delete(source);
    }
  };
  const read = (request: OpenCodeRead) => {
    const source = request === "refreshDirect" ? "direct" : request;
    const current = pending.get(source);
    if (source === "direct") {
      if (current && (detached || request === "refreshDirect")) stale.add(source);
      detached = false;
    }
    if (current) return current;
    const next = discover(source);
    pending.set(source, next);
    return next;
  };
  return { read, invalidate };
}
