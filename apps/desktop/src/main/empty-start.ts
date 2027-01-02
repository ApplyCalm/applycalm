// Starts with an empty workspace in place of a damaged one (ARCHITECTURE §9). All that belongs to the
// damaged one is in its folder, which moves aside in one step: whole, or not at all. What the
// computer keeps beside it, such as the settings and the sites' sign-ins, stays.
import { open, readdir, readFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { PRIVATE_FILE_MODE } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import type { KeptWorkspace } from "../shared/backup.ts";
import { isMissing } from "./file-errors.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { renameHeld } from "./workspace-export.ts";
import { free, WORKSPACE } from "./workspace-restore.ts";
import { closeWorkspace } from "./workspace.ts";

const DAMAGED = /^workspace-damaged-\d{8}-\d{6}(?:-\d+)?$/;
/** The file that names the workspace of the last move, and keeps whether the person read of it. */
export const RECORD = "kept-workspace.json";
const Kept = Schema.fromJsonString(
  Schema.Struct({ folder: Schema.String.check(Schema.isPattern(DAMAGED)), seen: Schema.Boolean }),
);
const readKept = Schema.decodeUnknownOption(Kept);
const writeKept = Schema.encodeSync(Kept);

/** Where the damaged workspace in `data` moves to at `time`, a name that nothing has yet. */
export const damagedAside = (data: string, time: string): string =>
  free(join(data, `workspace-damaged-${time}`));

/** What the record in `data` says, or nothing where there is none that can be read. */
async function recordIn(data: string) {
  try {
    return Option.getOrUndefined(readKept(await readFile(join(data, RECORD), "utf8")));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/**
 * Makes the record in `data` name `folder`, in one step. Another program, such as a Windows scanner,
 * may hold the one before for a moment. A link that stands in its place is replaced, never followed.
 */
async function record(data: string, { folder, seen }: KeptWorkspace): Promise<void> {
  const file = join(data, RECORD);
  const next = `${file}.next`;
  await rm(next, { force: true });
  try {
    const handle = await open(next, "wx", PRIVATE_FILE_MODE);
    try {
      await handle.writeFile(writeKept({ folder: basename(folder), seen }));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await renameHeld(next, file);
  } finally {
    await rm(next, { force: true });
  }
}

/**
 * Moves the damaged workspace in `data` to `aside`, so the next start makes an empty one. It fails
 * with everything in its place. The failed start may have the database open, and Windows moves no
 * folder with an open file in it, so this closes it first. The record goes first, as a stop right
 * after the move would leave the folder with no name. `failed` hears that a move that failed could
 * not put the record of before back. That one then names no folder, which counts as none.
 */
export async function moveDamagedAside(
  data: string,
  aside: string,
  failed: (error: unknown) => void,
): Promise<void> {
  const folder = join(data, WORKSPACE);
  await closeWorkspace(folder);
  const before = await recordIn(data);
  await record(data, { folder: aside, seen: false });
  try {
    await renameHeld(folder, aside);
  } catch (error) {
    const back = before ? record(data, before) : rm(join(data, RECORD), { force: true });
    await back.catch(failed);
    throw error;
  }
}

/** The damaged workspace the last move kept in `data`, while its folder is there. */
export async function keptDamaged(data: string): Promise<KeptWorkspace | undefined> {
  const entries = await readdir(data, { withFileTypes: true });
  // A file or a link is no workspace by its name alone.
  const names = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
  // A record lost since still leaves the folder, which the person then hears of once more.
  const newest = () =>
    names
      .filter((name) => DAMAGED.test(name))
      .toSorted()
      .at(-1);
  const { folder, seen } = (await recordIn(data)) ?? { folder: newest(), seen: false };
  // The person may keep their workspace elsewhere, and then the move took the link to it.
  const there = entries.some(
    (entry) => entry.name === folder && (entry.isDirectory() || entry.isSymbolicLink()),
  );
  return folder !== undefined && there ? { folder: join(data, folder), seen } : undefined;
}

// Two presses of Dismiss at once would both write the record.
const puttingAway = oneAtATime();

/** The person read where the damaged workspace is. Its folder stays as it is. */
export const putDamagedAway = (data: string): Promise<void> =>
  puttingAway.inTurn(async () => {
    const kept = await keptDamaged(data);
    if (kept !== undefined && !kept.seen) await record(data, { ...kept, seen: true });
  });
