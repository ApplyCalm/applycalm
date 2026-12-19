import { statSync } from "node:fs";
import { userInfo } from "node:os";
import { delimiter, join, parse } from "node:path";
import { Effect } from "effect";
import { inspectOpenCode } from "@applycalm/harness-bridge/opencode/probe";
import {
  parseOpenCodeModels,
  type OpenCodeModels,
  type ModelSource,
  type OpenCodeRead,
} from "../shared/settings.ts";
import { isMissing } from "./file-errors.ts";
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

export function openCodeInstallation(roots: SearchRoots, sources = managedFiles(roots.platform)) {
  if (sources.some(managed)) return undefined;
  const found = findTool(PROVIDERS.opencode, roots, null);
  return found
    ? {
        program: found.path,
        path: roots.pathDirs.join(delimiter),
        home: roots.home,
        ...(roots.dataHome ? { dataHome: roots.dataHome } : {}),
      }
    : undefined;
}

interface OpenCodeServices {
  readonly searchRoots: SearchRoots;
  readonly runsDir: string;
  readonly deletionFailed: () => void;
  readonly directModels: { ids?: ReadonlySet<string> };
}

export function openCodeReads(services: OpenCodeServices, signal: AbortSignal) {
  const pending = new Map<ModelSource, Promise<OpenCodeModels>>();
  let stale = false;
  const invalidate = () => {
    if (pending.has("direct")) stale = true;
  };
  const inspect = async (source: ModelSource) => {
    signal.throwIfAborted();
    const setup = openCodeInstallation(services.searchRoots);
    if (!setup) throw new Error("OpenCode is missing");
    const check = inspectOpenCode(setup, services.runsDir, source, services.deletionFailed);
    return parseOpenCodeModels(await Effect.runPromise(check, { signal }));
  };

  // Interrupting session/new can strand an OpenCode session. Let it finish, then recheck
  // before showing the list or allowing a job to save a model from it.
  const discover = async (source: ModelSource) => {
    const direct = source === "direct";
    if (direct) services.directModels.ids = new Set();
    try {
      while (true) {
        if (direct) stale = false;
        const result = await inspect(source).then(
          (models) => ({ models }),
          (error: unknown) => ({ error }),
        );
        if (direct && stale && !signal.aborted) continue;
        if ("error" in result) throw result.error;
        if (direct) services.directModels.ids = new Set(result.models.map((model) => model.id));
        return result.models;
      }
    } catch (error) {
      if (direct) delete services.directModels.ids;
      throw error;
    } finally {
      pending.delete(source);
    }
  };
  const read = (request: OpenCodeRead) => {
    if (request === "refreshDirect") invalidate();
    const source = request === "refreshDirect" ? "direct" : request;
    const current = pending.get(source);
    if (current) return current;
    const next = discover(source);
    pending.set(source, next);
    return next;
  };
  return { read, invalidate };
}
