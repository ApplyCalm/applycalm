// Counts of what the AI used that go for good: past their time, or by the person's word.
import { wipeDeleted } from "@applycalm/core/delete";
import { dropOldUsage } from "@applycalm/core/usage";
import type { Workspace } from "./workspace.ts";

export interface Forgetting {
  readonly workspace: Workspace;
  /** Hears that a deleted count may stay in the database's files until the app starts again. */
  readonly failed: (error: unknown) => void;
}

/** Runs `deletes`, and takes what it deleted out of the file SQLite writes ahead to as well. */
export async function forgetting(
  { workspace, failed }: Forgetting,
  deletes: Parameters<typeof workspace<unknown, unknown>>[0],
): Promise<void> {
  await workspace(deletes);
  await workspace(wipeDeleted).catch(failed);
}

/** Drops the counts past their time, so none is shown, exported or left on the disk. */
export async function dropOld({ workspace, failed }: Forgetting): Promise<void> {
  if (await workspace(dropOldUsage)) await workspace(wipeDeleted).catch(failed);
}
