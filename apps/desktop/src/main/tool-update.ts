// Updates a provider's tool with the command Settings shows, once its turns have ended.
import { providerOfKey, type ToolKey } from "../shared/providers.ts";
import type { ToolUpdate, ToolUpdated } from "../shared/tool-calls.ts";
import type { Newest, NewestTools } from "./newer-tool.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { SearchRoots } from "./provider-find.ts";
import { scriptEnv } from "./provider-install-env.ts";
import { runInstaller } from "./tool-installer.ts";
import { hasReached } from "./tool-source.ts";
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

/** What a press asks for: the version its page offered, and what brings that one. */
interface Offer {
  readonly wanted: string;
  /** The version the tool said at the press, and what is newer. */
  readonly found: Promise<readonly [string, Awaited<ReturnType<NewestTools>>]>;
}

async function update(
  services: UpdateServices,
  tool: ToolKey,
  { wanted, found }: Offer,
  tell: Tell,
): Promise<ToolUpdated> {
  const { searchRoots, installEnv, versionOf, atWork } = services;
  const id = providerOfKey(tool);
  const [had, newest] = await found;
  if (newest === null && hasReached(had, wanted)) return { kind: "updated", version: had };
  if (id === undefined || newest === null || newest === "failed") return failed();
  // The update before this one can have brought the same tool of another setup.
  const now = await versionOf(tool);
  if (hasReached(now, newest.version)) return { kind: "updated", version: now };
  const env = scriptEnv(id, searchRoots, installEnv);
  if (env === undefined || newest.start === undefined) return failed();
  const installer = { ...newest.start, env, cwd: searchRoots.home, platform: searchRoots.platform };
  const end = await atWork.updating(id, () => runInstaller(installer, tell));
  if (end === undefined) return { kind: "busy" };
  const version = await versionOf(tool);
  if (hasReached(version, newest.version)) return { kind: "updated", version };
  // A tool that no longer says its version is broken, whatever the installer thinks.
  return end.ok && version !== "" ? { kind: "unchanged" } : failed(end.reason);
}

/** Updates one tool at a time. A press while its update is queued or runs joins that one. */
export function toolUpdates(services: UpdateServices, told: (tool: ToolKey, line: string) => void) {
  const { newest, versionOf } = services;
  const queue = oneAtATime();
  const asked = new Map<ToolKey, Promise<ToolUpdated>>();
  const last = new Map<ToolKey, Newest>();
  // Read at the press, so one that waits brings what the person saw, whatever changes meanwhile.
  const offerOf = async (tool: ToolKey) => {
    const had = await versionOf(tool);
    const found = await newest({ tool, version: had });
    if (found !== null && found !== "failed") last.set(tool, found);
    // A failed update can leave a tool that says no version. Trying again brings the same one.
    return [had, had === "" ? (last.get(tool) ?? found) : found] as const;
  };
  return ({ tool, version }: ToolUpdate): Promise<ToolUpdated> => {
    const running = asked.get(tool);
    if (running !== undefined) return running;
    const offer = { wanted: version, found: offerOf(tool) };
    // One that fails while it waits is told once its turn comes.
    void Promise.allSettled([offer.found]);
    const answer = queue
      .inTurn(() => update(services, tool, offer, (line) => told(tool, line)))
      .finally(() => asked.delete(tool));
    asked.set(tool, answer);
    return answer;
  };
}
