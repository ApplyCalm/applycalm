// Safe workspace backup export into a user-chosen folder (PRD §5; T3_FEATURES §11).
import { lstatSync } from "node:fs";
import { chmod, cp, mkdtemp, realpath, rename, rm } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { setTimeout } from "node:timers/promises";
import { isStaged } from "@applycalm/core/pack";
import { backupDatabase, DATABASE_FILE } from "@applycalm/core/storage";
import { isBusy, isRefused } from "./file-errors.ts";
import { createFileWriters } from "./file-writers.ts";
import { markDrafts } from "./job-stash.ts";
import { cvFileSteps, jobFileSteps } from "./one-at-a-time.ts";
import { withRecordingsStill } from "./recording-files.ts";
import { dropOld } from "./usage-forget.ts";
import type { Workspace } from "./workspace.ts";

const UNFINISHED = "applycalm-unfinished-";

/** True when `candidate` is equal to `base` or sits inside it. */
export function isSameOrInside(base: string, candidate: string): boolean {
  const rel = relative(base, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

const pad = (value: number) => String(value).padStart(2, "0");

/** `now` as an export's folder and a workspace set aside carry it. */
export function stamp(now: Date): string {
  return [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    "-",
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
    pad(now.getUTCSeconds()),
  ].join("");
}

const STAMPED = /-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(?:-|$)/;

/** When `stamp` named the folder `path`, or nothing when it has another name by now. */
export function stampedAt(path: string): Date | undefined {
  const parts = STAMPED.exec(basename(path))?.slice(1);
  if (parts === undefined) return undefined;
  const [year, month, day, hour, minute, second] = parts;
  const made = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  // A date reads 30 February as 2 March, so only one that gives its name again is the folder's.
  return stamp(made) === `${year}${month}${day}-${hour}${minute}${second}` ? made : undefined;
}

/**
 * Copies the workspace folder into a fresh 0700 subfolder of `destinationFolder`, refusing any
 * path (including symlinks) inside the workspace and skipping temporary download files.
 * When `backupDb` is provided, SQLite writes an atomic backup first so copied files cover its rows.
 * The CVs' own files come right after it, and only until then does a change of one wait. The delete
 * of an application waits until its files are copied too.
 */
export async function exportWorkspace(
  workspaceFolder: string,
  destinationFolder: string,
  options: {
    readonly now?: Date;
    readonly backupDb?: (targetFile: string) => Promise<void>;
  } = {},
): Promise<string> {
  const root = await realpath(workspaceFolder);
  const dest = await realpath(destinationFolder);
  if (isSameOrInside(root, dest)) {
    throw new Error("Choose a folder outside the ApplyCalm workspace.");
  }
  // It has a backup's name only once it is whole, as the app or the disk may stop on the way.
  const unfinished = await mkdtemp(join(dest, `${UNFINISHED}${stamp(options.now ?? new Date())}-`));
  const target = join(dest, basename(unfinished).replace(UNFINISHED, "applycalm-workspace-"));
  try {
    await copyInto(unfinished, root, options.backupDb);
    await renameHeld(unfinished, target);
  } catch (error) {
    await removeAfter(error, unfinished);
    throw error;
  }
  return target;
}

/** Renames a folder, and waits up to 3 seconds for a program that reads it, as a Windows scanner does. */
export async function renameHeld(from: string, to: string): Promise<void> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (tries === 30 || !(isBusy(error) || isRefused(error))) throw error;
      await setTimeout(100);
    }
  }
}

/** Removes the `unfinished` copy that `cause` ended, and names both when that fails too. */
async function removeAfter(cause: unknown, unfinished: string): Promise<void> {
  const [removed] = await Promise.allSettled([
    rm(unfinished, { recursive: true, force: true, maxRetries: 3 }),
  ]);
  if (removed.status === "fulfilled") return;
  const why = `An unfinished copy stays in ${unfinished}`;
  throw new AggregateError([cause, removed.reason], why, { cause });
}

/** Copies the workspace at `root` into `target`, while no application loses its files. */
const copyInto = (...what: Parameters<typeof copyAll>): Promise<void> =>
  jobFileSteps.inTurn(() => copyAll(...what));

async function copyAll(
  target: string,
  root: string,
  backupDb: ((targetFile: string) => Promise<void>) | undefined,
): Promise<void> {
  await chmod(target, 0o700);
  const [downloading, cvs] = [join(root, "downloading"), join(root, "cvs")];
  await cvFileSteps.inTurn(async () => {
    if (backupDb !== undefined) await backupDb(join(target, DATABASE_FILE));
    if (lstatSync(cvs, { throwIfNoEntry: false }) !== undefined)
      await cp(cvs, join(target, "cvs"), { recursive: true });
  });
  const liveDbFiles = new Set([
    join(root, DATABASE_FILE),
    join(root, `${DATABASE_FILE}-wal`),
    join(root, `${DATABASE_FILE}-shm`),
  ]);
  await cp(root, target, {
    recursive: true,
    filter: (source) => {
      const full = resolve(source);
      if (isSameOrInside(downloading, full) || isSameOrInside(cvs, full)) return false;
      if (backupDb !== undefined && liveDbFiles.has(full)) return false;
      // The words of a pack or an email that was refused.
      if (isStaged(relative(root, full))) return false;
      return true;
    },
  });
}

/**
 * Copies the workspace as `exportWorkspace` does, without the counts of what the AI used that are
 * past their time, and takes deleted names out of the copy's drafts.
 */
export async function exportMarked(
  {
    workspace,
    folder,
    failed,
  }: {
    readonly workspace: Workspace;
    readonly folder: string;
    /** Reports a draft or a file of the database that may still hold what was deleted. */
    readonly failed: (error: unknown) => void;
  },
  destination: string,
): Promise<string> {
  // They may have run out since anything last looked, and the copy keeps what it takes along.
  await dropOld({ workspace, failed });
  const copying = () =>
    exportWorkspace(folder, destination, {
      backupDb: (targetFile) => workspace(backupDatabase(targetFile)),
    });
  const copy = await withRecordingsStill(copying);
  // The copy may hold a file as it was before a delete reached it.
  await markDrafts({ workspace, folder: copy, writers: createFileWriters() }).catch(failed);
  return copy;
}
