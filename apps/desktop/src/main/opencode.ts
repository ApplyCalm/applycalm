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
import { accountOfKey, type ToolKey } from "../shared/providers.ts";
import type { ToolReading } from "./own-tools.ts";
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
  /** Read through the setup that is meant. */
  readonly tools: Pick<ToolReading, "path" | "home" | "placed" | "typed">;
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
        env: tools.placed("opencode"),
        typed: tools.typed("opencode"),
      }
    : undefined;
}

/** The direct models of a setup's last list, each with its levels. */
type DirectModels = ReadonlyMap<string, readonly string[] | undefined>;

interface OpenCodeServices {
  readonly searchRoots: SearchRoots;
  readonly tools: Pick<ToolReading, "for">;
  readonly runsDir: string;
  readonly deletionFailed: () => void;
  /** Those of each setup by its key, and none for one whose list was not read. */
  readonly directModels: Map<ToolKey, DirectModels>;
  readonly known: KnownStore;
}

/** Asks OpenCode for the models of `source` now. */
export async function openCodeModels(
  services: OpenCodePlace & Pick<OpenCodeServices, "runsDir" | "deletionFailed">,
  source: ModelSource,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const setup = openCodeInstallation(services);
  if (!setup) throw new Error("OpenCode is missing");
  const check = inspectOpenCode(setup, services.runsDir, source, services.deletionFailed);
  return parseOpenCodeModels(await Effect.runPromise(check, { signal }));
}

function readsOf(services: OpenCodeServices, signal: AbortSignal, account: string | null) {
  const { directModels, known } = services;
  const key = account ?? "opencode";
  const pending = new Map<ModelSource, Promise<OpenCodeModels>>();
  const stale = new Set<ModelSource>();
  let detached = false;
  const invalidate = (reason?: "navigation") => {
    if (directModels.has(key)) directModels.set(key, new Map());
    for (const source of pending.keys()) stale.add(source);
    // After reload the old page no longer hears focus events. Only the new page can
    // authorize a job choice, even if the previous page's check finishes successfully.
    if (reason === "navigation" && pending.has("direct")) detached = true;
  };
  const inspect = (source: ModelSource) =>
    openCodeModels({ ...services, tools: services.tools.for(account) }, source, signal);

  // Interrupting session/new can strand an OpenCode session. Let it finish, then recheck
  // before showing the list or allowing a job to save a model from it.
  const discover = async (source: ModelSource) => {
    const direct = source === "direct";
    if (direct) directModels.set(key, new Map());
    try {
      while (true) {
        stale.delete(source);
        const told = known.asking("opencode", account);
        const result = await inspect(source).then(
          (models) => ({ models }),
          (error: unknown) => ({ error }),
        );
        signal.throwIfAborted();
        if (stale.has(source)) continue;
        if ("error" in result) throw result.error;
        const { models } = result;
        if (direct) told({ kind: "openCode", ...(account === null ? {} : { account }), models });
        if (direct && !detached)
          directModels.set(
            key,
            new Map(models.map(({ id, reasoningEfforts }) => [id, reasoningEfforts])),
          );
        return models;
      }
    } catch (error) {
      if (direct) directModels.delete(key);
      if (direct && !signal.aborted) known.forget(key, "openCode");
      throw error;
    } finally {
      pending.delete(source);
    }
  };
  const read = (request: Exclude<OpenCodeRead, object>) => {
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

/** The lists of OpenCode's setups, each its own. */
export function openCodeReads(services: OpenCodeServices, signal: AbortSignal) {
  const lists = new Map<string | null, ReturnType<typeof readsOf>>();
  const of = (account: string | null) => {
    const list = lists.get(account) ?? readsOf(services, signal, account);
    lists.set(account, list);
    return list;
  };
  return {
    read: (request: OpenCodeRead) =>
      typeof request === "object" ? of(request.account).read(request.read) : of(null).read(request),
    invalidate: (reason?: "navigation") => {
      // A list no page of this window asked for yet can stand from the window before it.
      for (const key of ["opencode", ...services.directModels.keys()]) of(accountOfKey(key));
      for (const list of lists.values()) list.invalidate(reason);
    },
  };
}
