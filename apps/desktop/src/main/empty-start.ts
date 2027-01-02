// Starts with an empty workspace in place of a damaged one (ARCHITECTURE §9). All that belongs to the
// damaged one is in its folder, which moves aside in one step: whole, or not at all. What the
// computer keeps beside it, such as the settings and the sites' sign-ins, stays.
import { open, readdir, readFile, rename, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { PRIVATE_FILE_MODE } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import type { KeptWorkspace } from "../shared/backup.ts";
import { isMissing } from "./file-errors.ts";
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

/**
 * Writes the record of `kept` beside its place, and answers how it takes that, which needs no room
 * on the disk. Both replace a link that stands there, and follow none.
 */
async function recorded(data: string, { folder, seen }: KeptWorkspace) {
  const file = join(data, RECORD);
  const next = `${file}.next`;
  await rm(next, { force: true });
  const handle = await open(next, "wx", PRIVATE_FILE_MODE);
  try {
    await handle.writeFile(writeKept({ folder: basename(folder), seen }));
    await handle.sync();
  } finally {
    await handle.close();
  }
  return { place: () => rename(next, file), drop: () => rm(next, { force: true }) };
}

/**
 * Moves the damaged workspace in `data` to `aside`, so the next start makes an empty one. It fails
 * with everything in its place. The failed start may have the database open, and Windows moves no
 * folder with an open file in it, so this closes it first. `failed` hears that the record of the
 * move could not take its place, as the workspace has moved by then.
 */
export async function moveDamagedAside(
  data: string,
  aside: string,
  failed: (error: unknown) => void,
): Promise<void> {
  const folder = join(data, WORKSPACE);
  await closeWorkspace(folder);
  const record = await recorded(data, { folder: aside, seen: false });
  try {
    await renameHeld(folder, aside);
  } catch (error) {
    await record.drop();
    throw error;
  }
  await record.place().catch(failed);
}

/** What the record in `data` says, or nothing where there is none that can be read. */
async function recordIn(data: string) {
  try {
    return Option.getOrUndefined(readKept(await readFile(join(data, RECORD), "utf8")));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** The damaged workspace the last move kept in `data`, while its folder is there. */
export async function keptDamaged(data: string): Promise<KeptWorkspace | undefined> {
  const names = await readdir(data);
  // A record lost since still leaves the folder, which the person then hears of once more.
  const newest = () =>
    names
      .filter((name) => DAMAGED.test(name))
      .toSorted()
      .at(-1);
  const { folder, seen } = (await recordIn(data)) ?? { folder: newest(), seen: false };
  if (folder === undefined || !names.includes(folder)) return undefined;
  return { folder: join(data, folder), seen };
}

/** The person read where the damaged workspace is. Its folder stays as it is. */
export async function putDamagedAway(data: string): Promise<void> {
  const kept = await keptDamaged(data);
  if (kept === undefined || kept.seen) return;
  const record = await recorded(data, { ...kept, seen: true });
  await record.place();
}
