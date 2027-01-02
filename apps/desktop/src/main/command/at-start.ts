// What a start of the app does for the messages of the command line tool (ARCHITECTURE §9). One can
// come from the moment the start holds the app's lock, and is taken once the start worked.
import type { GoesOn } from "@applycalm/core/resume";
import type { Resumed } from "../job-resume.ts";
import { refuseLost, refuseNewer, workspaceFolder } from "../workspace-restore.ts";
import { handovers } from "./handover.ts";

/**
 * The workspace's folder in `data`, as `workspaceFolder` gives it, unless a newer build wrote it or its
 * database is gone. A
 * start that puts another workspace in place drops the messages, as the number each names may be
 * another job there.
 */
export async function folderAtStart(
  data: string,
  undone: (kept: string) => void,
  messages: Pick<typeof handovers, "keepNone"> = handovers,
): Promise<string> {
  const folder = await workspaceFolder(data, undone, messages.keepNone);
  refuseLost(folder);
  refuseNewer(folder);
  return folder;
}

/**
 * Goes on with the turns the app closed on, then takes the messages. Those turns hold the line as
 * soon as they are asked for (job-resume.ts), so a turn a message starts waits for them.
 */
export function goOnAtStart(
  runs: Pick<Resumed, "goOnAfterRestart">,
  going: readonly GoesOn[],
  failed: (error: unknown) => void,
  messages: Pick<typeof handovers, "open"> = handovers,
): void {
  void runs.goOnAfterRestart(going).catch(failed);
  messages.open();
}
