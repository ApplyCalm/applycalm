// Updates a provider's tool with the command Settings shows, once its turns have ended.
import type { ProviderId, ToolKey } from "../shared/providers.ts";
import { providerOfKey } from "../shared/providers.ts";
import type { ToolUpdated } from "../shared/tool-calls.ts";
import type { NewestTools } from "./newer-tool.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { SearchRoots } from "./provider-find.ts";
import { scriptEnv } from "./provider-install-env.ts";
import { runInstaller } from "./tool-installer.ts";
import { isBehind } from "./tool-source.ts";
import type { ToolsAtWork } from "./tools-at-work.ts";

interface UpdateServices {
  readonly searchRoots: SearchRoots;
  readonly installEnv: Readonly<Record<string, string>>;
  /** The newest version that is out, and the program that brings it. */
  readonly newest: NewestTools;
  /** The version the tool of `key` prints now, or nothing when it does not answer. */
  readonly versionOf: (key: ToolKey) => Promise<string>;
  readonly atWork: Pick<ToolsAtWork, "updating">;
}

type Tell = (line: string) => void;

const failed = (reason = ""): ToolUpdated => ({ kind: "failed", reason });

async function update(services: UpdateServices, id: ProviderId, tool: ToolKey, tell: Tell) {
  const { searchRoots, installEnv, newest, versionOf, atWork } = services;
  // Another setup's update can have brought the same tool by now, or the person themselves.
  const had = await versionOf(tool);
  const found = await newest({ tool, version: had });
  if (found === null && had !== "") return { kind: "updated", version: had } as const;
  if (found === null || found === "failed" || found.start === undefined) return failed();
  const env = scriptEnv(id, searchRoots, installEnv);
  if (env === undefined) return failed();
  const installer = { ...found.start, env, cwd: searchRoots.home, platform: searchRoots.platform };
  const end = await atWork.updating(id, () => runInstaller(installer, tell));
  if (end === undefined) return { kind: "busy" } as const;
  const version = await versionOf(tool);
  if (version !== "" && !isBehind(version, found.version))
    return { kind: "updated", version } as const;
  return end.ok ? ({ kind: "unchanged" } as const) : failed(end.reason);
}

/** Updates one tool at a time. A press while its update is queued or runs joins that one. */
export function toolUpdates(services: UpdateServices, told: (tool: ToolKey, line: string) => void) {
  const queue = oneAtATime();
  const asked = new Map<ToolKey, Promise<ToolUpdated>>();
  return (tool: ToolKey): Promise<ToolUpdated> => {
    const id = providerOfKey(tool);
    if (id === undefined) return Promise.resolve(failed());
    const running = asked.get(tool);
    if (running !== undefined) return running;
    const answer = queue
      .inTurn(() => update(services, id, tool, (line) => told(tool, line)))
      .finally(() => asked.delete(tool));
    asked.set(tool, answer);
    return answer;
  };
}
