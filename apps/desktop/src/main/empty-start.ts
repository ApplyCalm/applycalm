// Starts with an empty workspace in place of a damaged one (ARCHITECTURE §9). All that belongs to the
// damaged one is in its folder, which moves aside in one step: whole, or not at all. What the
// computer keeps beside it, such as the settings and the sites' sign-ins, stays.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { writePrivateFile } from "@applycalm/core/private-file";
import { isMissing } from "./file-errors.ts";
import { renameHeld } from "./workspace-export.ts";
import { free, WORKSPACE } from "./workspace-restore.ts";
import { closeWorkspace } from "./workspace.ts";

const DAMAGED = /^workspace-damaged-\d{8}-\d{6}(?:-\d+)?$/;
// Names the last damaged workspace the person put away the notice of.
const PUT_AWAY = "workspace-damaged-seen";

/** Where the damaged workspace in `data` moves to at `time`, a name that nothing has yet. */
export const damagedAside = (data: string, time: string): string =>
  free(join(data, `workspace-damaged-${time}`));

/**
 * Moves the damaged workspace in `data` to `aside`, so the next start makes an empty one. It fails
 * with everything in its place. The failed start may have the database open, and Windows moves no
 * folder with an open file in it, so this closes it first.
 */
export async function moveDamagedAside(data: string, aside: string): Promise<void> {
  const folder = join(data, WORKSPACE);
  await closeWorkspace(folder);
  await renameHeld(folder, aside);
}

/** The name of the damaged workspace that moved aside last, if it is still there. */
async function lastDamaged(data: string): Promise<string | undefined> {
  const names = await readdir(data);
  return names
    .filter((name) => DAMAGED.test(name))
    .toSorted()
    .at(-1);
}

async function putAwayIn(data: string): Promise<string> {
  try {
    return await readFile(join(data, PUT_AWAY), "utf8");
  } catch (error) {
    if (isMissing(error)) return "";
    throw error;
  }
}

/** The damaged workspace the app still tells the person of, until they put that away. */
export async function keptDamaged(data: string): Promise<string | undefined> {
  const last = await lastDamaged(data);
  // The names sort by their time, and one the person deleted since must not bring back an older one.
  return last === undefined || last <= (await putAwayIn(data)) ? undefined : join(data, last);
}

/** The person read where the damaged workspace is. Its folder stays as it is. */
export async function putDamagedAway(data: string): Promise<void> {
  const last = await lastDamaged(data);
  if (last !== undefined) await writePrivateFile(join(data, PUT_AWAY), last, { flush: true });
}
