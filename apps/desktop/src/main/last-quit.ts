// What the last quit, crash or lost power left half done in the workspace, settled as the app starts.
import { rm } from "node:fs/promises";
import { endWorkingRuns } from "@applycalm/core/runs";
import { recoverApprovals } from "./cv-recover.ts";
import { downloadingIn } from "./downloads.ts";
import type { Workspace } from "./workspace.ts";

/** Runs before the page asks for anything. `failed` reports what could not be settled. */
export async function settleLastQuit(
  workspace: Workspace,
  folder: string,
  failed: (error: unknown) => void,
): Promise<void> {
  // A run the app left at work when it last quit has no turn any more.
  await workspace(endWorkingRuns);
  // An approval a lost power cut off leaves the CV files of before it set aside.
  for (const error of await workspace(recoverApprovals(folder))) failed(error);
  // A download the app left half saved when it last quit is not kept.
  await rm(downloadingIn(folder), { recursive: true, force: true });
}
