// The files a page in the person's tab downloads, which go into the application's `downloads`
// folder and which the feed names (ARCHITECTURE §4.5). Uploads never read from that folder.
import { closeSync, constants, openSync, renameSync, rmSync } from "node:fs";
import { copyFile, link, lstat, mkdir, open, readdir, rm, stat, statfs } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { within } from "./cv-file-name.ts";
import { PRIVATE_FILE_MODE } from "./private-file.ts";
import type { DownloadWhy } from "./run-events.ts";
import { append, runsOf } from "./runs.ts";

// What keepCopy calls a copy until it is whole, after the folder its file came in.
const HALF_COPIED = /^\.(?:downloading|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.part$/;

/**
 * The name a page gave a file, as a name in the downloads folder: its last part only, and never
 * one of a copy still being made, which a crash leaves to be removed.
 */
export function downloadName(name: string): string {
  const last = basename(name.replaceAll("\\", "/"));
  return ["", ".", ".."].includes(last) || HALF_COPIED.test(last) ? "download" : last;
}

const taken = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "EEXIST";

// A site that sends one file a hundred times is not given a hundred and first name.
const MOST_NAMES = 100;
const ENDING_BYTES = 32;

/**
 * Waits until the disk holds `staged`, which only the person may open. A symbolic link is refused.
 * A file with a second name keeps its mode: the name may be the person's own, outside the
 * workspace, or the one this app gave it before a crash, with the mode already set.
 */
async function settle(staged: string): Promise<void> {
  // Windows flushes a file only through a handle that may write it.
  const file = await open(staged, constants.O_RDWR | (constants.O_NOFOLLOW ?? 0));
  try {
    if ((await file.stat()).nlink === 1) await file.chmod(PRIVATE_FILE_MODE);
    await file.sync();
  } finally {
    await file.close();
  }
}

/** Whether `one` and `other` are names of the same file. */
async function isSameFile(one: string, other: string): Promise<boolean> {
  const [a, b] = [await lstat(one, { bigint: true }), await lstat(other, { bigint: true })];
  return a.ino === b.ino && a.dev === b.dev;
}

/** The names a download of `name` may get, in turn. A disk takes 255 bytes for one. */
function* candidates(name: string) {
  const kept = downloadName(name);
  const last = extname(kept);
  // What follows the last dot of a long name can be most of it, and is no ending then.
  const extension = Buffer.byteLength(last) > ENDING_BYTES ? "" : last;
  const stem = basename(kept, extension);
  for (let tried = 0; tried < MOST_NAMES; tried += 1) {
    const suffix = tried === 0 ? extension : ` (${tried})${extension}`;
    // A cut can leave the name of a copy that was cut off, which the next download removes.
    yield downloadName(within(stem, 255 - Buffer.byteLength(suffix)) + suffix);
  }
}

/** A crash can leave both links even after an earlier candidate becomes free. */
export async function alreadyKept(staged: string, folder: string, name: string) {
  const source = await lstat(staged, { bigint: true });
  if (!source.isFile() || source.nlink < 2n) return undefined;
  for (const file of candidates(name)) {
    const found = await lstat(join(folder, "downloads", file), { bigint: true }).catch(
      (cause: unknown) => {
        if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") return undefined;
        throw cause;
      },
    );
    if (found?.ino === source.ino && found.dev === source.dev) return file;
  }
  return undefined;
}

async function freeName(
  name: string,
  takes: (file: string) => boolean | Promise<boolean>,
): Promise<string> {
  for (const file of candidates(name)) if (await takes(file)) return file;
  throw new Error(`Every name for ${downloadName(name)} in the downloads folder is taken.`);
}

/** Links `staged` as `to`. False when another file has that name. */
async function linked(staged: string, to: string): Promise<boolean> {
  try {
    await link(staged, to);
    return true;
  } catch (cause) {
    if (!taken(cause)) throw cause;
    return isSameFile(staged, to);
  }
}

/**
 * Moves `copy` to `to`. False when a file has that name. A rename writes over a file, so an empty
 * one of this app's own takes the name first, which the system gives to one program alone.
 */
function moved(copy: string, to: string): boolean {
  try {
    closeSync(openSync(to, "wx", PRIVATE_FILE_MODE));
  } catch (cause) {
    if (taken(cause)) return false;
    throw cause;
  }
  try {
    renameSync(copy, to);
    return true;
  } catch (cause) {
    rmSync(to, { force: true });
    throw cause;
  }
}

/**
 * Copies `staged` into the folder `into`, for a disk that has no links. The copy gets a free name
 * once it is whole. One a crash cut off keeps its own hidden name, which the next try takes over.
 */
export async function keepCopy(staged: string, into: string, name: string): Promise<string> {
  const copy = join(into, `.${basename(dirname(staged))}.part`);
  try {
    await rm(copy, { force: true });
    await copyFile(staged, copy, constants.COPYFILE_EXCL);
    await settle(copy);
    return await freeName(name, (file) => moved(copy, join(into, file)));
  } finally {
    await rm(copy, { force: true });
  }
}

/**
 * Gives the downloaded file `staged` a second name in the `downloads` folder of the application's
 * `folder`: the page's `name`, or "name (1)" and on while another file has it. A crash leaves no
 * half of a file there, and none is written over. Answers with that name. The caller removes
 * `staged`, and one kept already, before a crash could remove it, keeps the name it got. Where
 * the disk refuses the link, a copy is kept.
 */
export async function keepDownload(staged: string, folder: string, name: string): Promise<string> {
  const into = join(folder, "downloads");
  await mkdir(into, { recursive: true });
  await settle(staged);
  try {
    return await freeName(name, (file) => linked(staged, join(into, file)));
  } catch {
    // Each system names a disk without links its own way, and any other trouble stops the copy too.
    return keepCopy(staged, into, name);
  }
}

/** What an application's downloads folder may hold, and what the disk keeps free, in bytes. */
export interface Room {
  readonly files: number;
  readonly bytes: number;
  readonly free: number;
}

/**
 * How many files the `downloads` folder `into` holds and their bytes, none when it is missing. A
 * copy a crash cut off goes first. Files are kept one at a time, so none is still being made.
 */
async function heldIn(into: string): Promise<{ readonly files: number; readonly bytes: number }> {
  const names = await readdir(into).catch((cause: unknown) => {
    if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") return [];
    throw cause;
  });
  const cutOff = names.filter((name) => HALF_COPIED.test(name));
  for (const name of cutOff) await rm(join(into, name), { force: true });
  const whole = names.filter((name) => !HALF_COPIED.test(name));
  const sizes = await Promise.all(whole.map(async (name) => (await lstat(join(into, name))).size));
  return { files: whole.length, bytes: sizes.reduce((sum, size) => sum + size, 0) };
}

/**
 * Why the `downloads` folder of the application's `folder` has no room for the downloaded file
 * `staged`: it is "full" when its files or their bytes would pass `room`, and "disk" when the
 * copy, with the `owed` bytes the downloads still coming may yet take, would leave the disk less
 * than `room.free`. Undefined when it has room.
 */
export async function noRoom(
  staged: string,
  folder: string,
  room: Room,
  owed = 0,
): Promise<"full" | "disk" | undefined> {
  const { size } = await stat(staged);
  const held = await heldIn(join(folder, "downloads"));
  if (held.files >= room.files || held.bytes + size > room.bytes) return "full";
  // The staged file shares the workspace's disk with the application's folder.
  const disk = await statfs(staged);
  return disk.bavail * disk.bsize - size - owed < room.free ? "disk" : undefined;
}

/**
 * A file a page downloaded: the name it was kept under, or the page's name when it was not kept,
 * with why when a limit stopped it.
 */
export interface Download {
  readonly file: string;
  readonly kept: boolean;
  readonly why?: DownloadWhy;
}

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/**
 * Notes `download` on the last run of `application`, ended or not, at the time it ended, in one
 * transaction, as `append` reads the run's events and writes them back.
 */
export const noteDownload = (application: number, download: Download) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const last = (yield* runsOf(application)).at(-1);
      if (last === undefined) yield* Effect.die(new Error("No run to note the download on."));
      else yield* append(last.id, [{ kind: "download", ...download, at: yield* now }]);
    });
    yield* sql.withTransaction(noting);
  });
