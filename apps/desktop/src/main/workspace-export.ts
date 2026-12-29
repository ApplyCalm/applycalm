// Safe workspace backup export into a user-chosen folder (PRD §5; T3_FEATURES §11).
import { lstatSync } from "node:fs";
import { chmod, cp, mkdtemp, realpath } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { backupDatabase, DATABASE_FILE } from "@applycalm/core/storage";
import { createFileWriters } from "./file-writers.ts";
import { markDrafts } from "./job-stash.ts";
import { cvFileSteps } from "./one-at-a-time.ts";
import { withRecordingsStill } from "./recording-files.ts";
import { dropOld } from "./usage-forget.ts";
import type { Workspace } from "./workspace.ts";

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
  return Number.isNaN(made.getTime()) ? undefined : made;
}

/**
 * Copies the workspace folder into a fresh 0700 subfolder of `destinationFolder`, refusing any
 * path (including symlinks) inside the workspace and skipping temporary download files.
 * When `backupDb` is provided, SQLite writes an atomic backup first so copied files cover its rows.
 * The CVs' own files come right after it, and only until then does a change of one wait.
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
  const target = await mkdtemp(
    join(dest, `applycalm-workspace-${stamp(options.now ?? new Date())}-`),
  );
  await chmod(target, 0o700);
  const [downloading, cvs] = [join(root, "downloading"), join(root, "cvs")];
  await cvFileSteps.inTurn(async () => {
    if (options.backupDb !== undefined) await options.backupDb(join(target, DATABASE_FILE));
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
      if (options.backupDb !== undefined && liveDbFiles.has(full)) return false;
      return true;
    },
  });
  return target;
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
