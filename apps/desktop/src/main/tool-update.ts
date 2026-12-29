// Updates a provider's tool with the command Settings shows, once its turns have ended.
import type { ProviderId, ToolKey } from "../shared/providers.ts";
import type { ToolUpdate, ToolUpdated } from "../shared/tool-calls.ts";
import type { Newest, NewestTools } from "./newer-tool.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { SearchRoots } from "./provider-find.ts";
import { scriptEnv } from "./provider-install-env.ts";
import { runInstaller } from "./tool-installer.ts";
import { hasReached } from "./tool-source.ts";
import type { ToolsAtWork } from "./tools-at-work.ts";

type Found = Awaited<ReturnType<NewestTools>>;

/** A setup's tool as its settings stood at the press, whatever is saved while its update waits. */
export interface PressedTool {
  readonly id: ProviderId;
  /** The path the person set for it, if any. */
  readonly path: string | null;
  /** The version it prints now, or nothing when it does not answer. */
  readonly version: () => Promise<string>;
  /** The newest version that is out when it has `version`, and the program that brings it. */
  readonly newest: (version: string) => Promise<Found>;
}

interface UpdateServices {
  readonly searchRoots: SearchRoots;
  readonly installEnv: Readonly<Record<string, string>>;
  readonly toolOf: (key: ToolKey) => PressedTool | undefined;
  readonly atWork: Pick<ToolsAtWork, "updating">;
}

type Tell = (line: string) => void;

const failed = (reason = ""): ToolUpdated => ({ kind: "failed", reason });

/** What a press asks for: the version its page offered, and what brings that one. */
interface Offer {
  readonly wanted: string;
  readonly pressed: PressedTool;
  readonly found: Promise<Found>;
}

async function update(
  { searchRoots, installEnv, atWork }: UpdateServices,
  { wanted, pressed, found }: Offer,
  tell: Tell,
): Promise<ToolUpdated> {
  const newest = await found;
  // The update before this one can have brought the same tool of another setup.
  const now = await pressed.version();
  if (hasReached(now, wanted)) return { kind: "updated", version: now };
  if (newest === null || newest === "failed" || newest.start === undefined) return failed();
  const env = scriptEnv(pressed.id, searchRoots, installEnv);
  if (env === undefined) return failed();
  const installer = { ...newest.start, env, cwd: searchRoots.home, platform: searchRoots.platform };
  const end = await atWork.updating(pressed.id, () => runInstaller(installer, tell));
  if (end === undefined) return { kind: "busy" };
  const version = await pressed.version();
  if (hasReached(version, newest.version)) return { kind: "updated", version };
  // A tool that no longer says its version is broken, whatever the installer thinks.
  return end.ok && version !== "" ? { kind: "unchanged" } : failed(end.reason);
}

/** Updates one tool at a time. A press while its update is queued or runs joins that one. */
export function toolUpdates(services: UpdateServices, told: (tool: ToolKey, line: string) => void) {
  const queue = oneAtATime();
  const asked = new Map<ToolKey, Promise<ToolUpdated>>();
  const last = new Map<string, Newest>();
  const offerOf = async ({ id, path, version, newest }: PressedTool): Promise<Found> => {
    // Setups without a path of their own share one installation.
    const installation = `${id} ${path ?? ""}`;
    const had = await version();
    const found = await newest(had);
    if (found !== null && found !== "failed") last.set(installation, found);
    // A failed update can leave a tool that says no version. Trying again brings the same one.
    return had === "" ? (last.get(installation) ?? found) : found;
  };
  return ({ tool, version }: ToolUpdate): Promise<ToolUpdated> => {
    const running = asked.get(tool);
    if (running !== undefined) return running;
    const pressed = services.toolOf(tool);
    if (pressed === undefined) return Promise.resolve(failed());
    const offer = { wanted: version, pressed, found: offerOf(pressed) };
    // One that fails while it waits is told once its turn comes.
    void Promise.allSettled([offer.found]);
    const answer = queue
      .inTurn(() => update(services, offer, (line) => told(tool, line)))
      .finally(() => asked.delete(tool));
    asked.set(tool, answer);
    return answer;
  };
}
