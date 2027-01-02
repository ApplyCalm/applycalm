// A file a page of the tab downloads goes into the `downloads` folder of the application whose turn
// last used the tab, and the feed names it (ARCHITECTURE §4.5). It is saved outside every
// application's folder while it comes, as T3 Code saves one, so no upload can read it half saved.
// Limits keep what a page's downloads take of the disk bounded: each file's bytes, how many come
// at once, and how many an application's pages start in one launch, and its folder's room.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync, statfsSync } from "node:fs";
import { lstat, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ComingDownload, PlaceDownload } from "@applycalm/browser-engine/downloads";
import { applicationFolder, listApplications } from "@applycalm/core/applications";
import {
  alreadyKept,
  type Download,
  downloadName,
  keepDownload,
  noRoom,
  noteDownload,
  type Room,
} from "@applycalm/core/downloads";
import type { DownloadWhy } from "@applycalm/core/run-events";
import {
  DOWNLOAD_MEGABYTES,
  DOWNLOADS_A_LAUNCH,
  DOWNLOADS_AT_ONCE,
} from "../shared/download-limits.ts";
import { isFileError, isMissing } from "./file-errors.ts";
import { type FileWriters, fileWriters } from "./file-writers.ts";
import { type UnderWay, untilOver } from "./under-way.ts";
import type { Workspace } from "./workspace.ts";

/** What a page's downloads may take (ARCHITECTURE §4.5). */
export interface DownloadLimits {
  /** The most bytes one file may have. */
  readonly fileBytes: number;
  /** How many may come at once; a newer one stops the oldest. */
  readonly atOnce: number;
  /** How many an application's pages may start while the app runs. */
  readonly aLaunch: number;
  /** What an application's downloads folder may hold, and what the disk keeps free. */
  readonly room: Room;
}

const MEGABYTE = 1_000_000;

const DOWNLOAD_LIMITS: DownloadLimits = {
  fileBytes: DOWNLOAD_MEGABYTES * MEGABYTE,
  atOnce: DOWNLOADS_AT_ONCE,
  aLaunch: DOWNLOADS_A_LAUNCH,
  // The disk keeps a gigabyte free, so the workspace's own file can still grow.
  room: { files: 100, bytes: 500 * MEGABYTE, free: 1000 * MEGABYTE },
};

export interface DownloadOptions {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds every application's folder. */
  readonly folder: string;
  /** The application owning `tabId` (or the primary tab), or undefined when none is bound. */
  readonly tabUser: (tabId?: number) => number | undefined;
  readonly changed: (application: number) => void;
  /** The limits to hold to: the app's own, unless a test gives small ones. */
  readonly limits?: DownloadLimits;
  /** What a quit waits for, which each file that came whole joins until it is kept. */
  readonly underWay?: UnderWay;
  /** What a delete of an application stops and waits for: the app's own, unless a test gives one. */
  readonly writers?: FileWriters;
}

/** What keeping a file that came needs, with the limits to hold to, and what a delete waits for. */
type Keeping = Pick<DownloadOptions, "workspace" | "folder" | "changed"> &
  Required<Pick<DownloadOptions, "limits" | "writers">>;

/** The folder of the workspace that holds each download while it comes. */
export const downloadingIn = (folder: string): string => join(folder, "downloading");

/** Where in it a file that came whole waits to be kept, so a start after a crash finds it. */
const wholeIn = (folder: string): string => join(downloadingIn(folder), "whole");

/** Whether a file that came whole waits to be kept in the workspace in `folder`. */
export const holdsWhole = (folder: string): boolean =>
  existsSync(wholeIn(folder)) &&
  readdirSync(wholeIn(folder), { recursive: true, withFileTypes: true }).some((entry) =>
    entry.isFile(),
  );

/**
 * Moves the file at `path`, which came whole for `application`, among those that wait to be kept,
 * under its own name. Answers with where it is: `path` still, when the disk refuses the move.
 */
function setWhole(folder: string, application: number, path: string, name: string): string {
  const own = join(wholeIn(folder), String(application), randomUUID());
  const whole = join(own, downloadName(name));
  try {
    mkdirSync(own, { recursive: true });
    renameSync(path, whole);
    return whole;
  } catch {
    return path;
  }
}

/**
 * Removes each folder the file at `path` waited in, up to the `downloading` folder of the workspace
 * in `folder`. It keeps the thread, so no other file can come between.
 */
function clearWait(folder: string, path: string): void {
  try {
    for (let at = dirname(path); at !== downloadingIn(folder); at = dirname(at)) rmdirSync(at);
  } catch (error) {
    // Another file waits in the folder. An empty one the system holds goes at the next start.
    if (!isFileError(error)) throw error;
  }
}

interface Came {
  readonly application: number;
  /** Where the tab saved it while it came. */
  readonly path: string;
  /** The page's name for it. */
  readonly name: string;
  readonly completed: boolean;
  /** Why a limit stopped it, if one did. */
  readonly why: DownloadWhy | undefined;
}

const notKept = (name: string, why?: DownloadWhy): Download =>
  why === undefined
    ? { file: downloadName(name), kept: false }
    : { file: downloadName(name), kept: false, why };

/** Notes `download` in the feed of `application`, unless the person deleted it. */
const note = (options: Keeping, application: number, download: Download) =>
  options.writers.writeOnceSure(application, async () => {
    await options.workspace(noteDownload(application, download));
    options.changed(application);
  });

/**
 * Keeps a download in its application's folder when it came whole and has room there, with the
 * `owed` bytes the downloads still coming may yet take.
 */
async function kept(options: Keeping, came: Came, owed: () => number): Promise<Download> {
  const { application, path, name } = came;
  if (!came.completed || came.why !== undefined) return notKept(name, came.why);
  // Before its job is recorded, the application has no folder to keep the file in.
  const dir = await options.workspace(applicationFolder(application));
  if (dir === null) return notKept(name);
  const target = join(options.folder, dir);
  try {
    const file = await alreadyKept(path, target, name);
    if (file !== undefined) return { file, kept: true };
    const full = await noRoom(path, target, options.limits.room, owed());
    if (full !== undefined) return notKept(name, full);
    return { file: await keepDownload(path, target, name), kept: true };
  } catch {
    // A file the folder cannot take, as on a full disk, is not kept, and the feed says so.
    return notKept(name);
  }
}

/**
 * Keeps a download that came whole in its application's folder, and notes it either way, once
 * nothing of it is left coming. One of a deleted application is dropped, and one that ends while a
 * delete is on its way waits where it is until that is sure.
 */
async function keep(options: Keeping, came: Came, owed: () => number): Promise<void> {
  let download: Download | undefined;
  try {
    download = await options.writers.writeOnceSure(came.application, () =>
      kept(options, came, owed),
    );
  } finally {
    await rm(came.path, { force: true });
    clearWait(options.folder, came.path);
  }
  if (download !== undefined) await note(options, came.application, download);
}

/** Whether `at` is a folder there, and no link to one. */
const isOwnFolder = (at: string): Promise<boolean> =>
  lstat(at).then(
    (seen) => seen.isDirectory(),
    (cause: unknown) => {
      if (isMissing(cause)) return false;
      throw cause;
    },
  );

/** The folders or the files in the folder `at`. A link leads elsewhere, so it is neither. */
async function namesIn(at: string, kind: "folders" | "files"): Promise<string[]> {
  const entries = await readdir(at, { withFileTypes: true });
  return entries
    .filter((entry) => (kind === "folders" ? entry.isDirectory() : entry.isFile()))
    .map(({ name }) => name);
}

/**
 * Keeps each file that came whole before a crash or a lost power, and that the app had not kept
 * yet. It runs as the app starts, before any page downloads. A file it cannot keep goes to
 * `failed`, and the others are still kept. So does a folder it cannot read. It answers in which
 * folders a file may still wait therefore.
 */
export async function keepWhole(
  given: Pick<DownloadOptions, "workspace" | "folder">,
  failed: (error: unknown) => void,
): Promise<ReadonlySet<string>> {
  const unread = new Set<string>();
  const orElse =
    <T>(none: T, within: string) =>
    (error: unknown): T => {
      unread.add(within);
      failed(error);
      return none;
    };
  const isThere = (at: string) => isOwnFolder(at).catch(orElse(false, at));
  const names = (at: string, kind: "folders" | "files", within: string) =>
    namesIn(at, kind).catch(orElse([], within));
  const options = {
    ...given,
    changed: () => undefined,
    limits: DOWNLOAD_LIMITS,
    writers: fileWriters,
  };
  const root = wholeIn(given.folder);
  if (!(await isThere(downloadingIn(given.folder))) || !(await isThere(root))) return unread;
  // The app may have closed on the delete of one before its file was dropped.
  const there = new Set((await given.workspace(listApplications)).map(({ id }) => String(id)));
  for (const application of (await names(root, "folders", root)).filter((id) => there.has(id))) {
    const within = join(root, application);
    for (const own of await names(within, "folders", within))
      for (const name of await names(join(within, own), "files", within)) {
        const path = join(within, own, name);
        const came = { application: Number(application), path, name, completed: true };
        await keep(options, { ...came, why: undefined }, () => 0).catch(failed);
      }
  }
  return unread;
}

/**
 * Removes what the last quit left in the `downloading` folder: a download half saved, what a delete set
 * aside, and the files that came whole outside the folders `unread`, which `keepWhole` answers. A
 * link goes without what it leads to.
 */
export async function clearDownloading(
  folder: string,
  unread: ReadonlySet<string>,
  failed: (error: unknown) => void,
): Promise<void> {
  const [root, whole] = [downloadingIn(folder), wholeIn(folder)];
  const goes = async (at: string): Promise<boolean> => {
    if (unread.has(at)) return false;
    const isOpened = (at === root || at === whole) && (await isOwnFolder(at));
    let isEmpty = true;
    // One that cannot go keeps no other, as a deleted application's files may be among them.
    for (const name of isOpened ? await readdir(at) : [])
      if (!(await goes(join(at, name)))) isEmpty = false;
    if (!isEmpty) return false;
    try {
      await rm(at, { recursive: true, force: true });
      return true;
    } catch (error) {
      failed(error);
      return false;
    }
  };
  await goes(root);
}

/** One download that is still coming, the bytes of it that came, and why a limit stopped it. */
interface Coming {
  readonly stop: () => void;
  bytes: number;
  why: DownloadWhy | undefined;
}

/** The bytes the downloads in `coming` may yet take before each reaches `fileBytes`. */
const owedBy = (coming: readonly Coming[], fileBytes: number): number =>
  coming.reduce((sum, { bytes }) => sum + Math.max(0, fileBytes - bytes), 0);

/** The bytes free on the disk of `downloading`, which it makes first, or none when it cannot. */
function diskFree(downloading: string): number | undefined {
  try {
    mkdirSync(downloading, { recursive: true });
    const { bavail, bsize } = statfsSync(downloading);
    return bavail * bsize;
  } catch {
    return undefined;
  }
}

/**
 * Runs each keep once the one before it has ended, so each reads the folder's room after the
 * copy before it. A keep that fails still reaches the app's error log, as nothing awaits it.
 */
function oneKeepAtATime(work: UnderWay | undefined): (step: () => Promise<void>) => void {
  let last: Promise<void> = Promise.resolve();
  return (step) => {
    const turn = last.then(step);
    last = new Promise((next) => {
      void untilOver(work, turn).finally(next);
    });
  };
}

/**
 * Stops `coming` for `why`, once. It leaves those coming now at once, though its end comes
 * later, so it neither counts against the disk nor makes a newer download stop another.
 */
function stopFor(comingNow: Coming[], coming: Coming, why: DownloadWhy): void {
  if (coming.why !== undefined) return;
  coming.why = why;
  const at = comingNow.indexOf(coming);
  if (at !== -1) comingNow.splice(at, 1);
  coming.stop();
}

/**
 * Whether the application's pages may start one more download in this launch. The first past the
 * limit is noted; the ones after it are cancelled with no note, as each note rewrites the run.
 */
function startsAnother(
  options: Keeping,
  started: Map<number, number>,
  application: number,
  download: ComingDownload,
): boolean {
  const count = (started.get(application) ?? 0) + 1;
  started.set(application, count);
  if (count <= options.limits.aLaunch) return true;
  if (count === options.limits.aLaunch + 1)
    void note(options, application, notKept(download.name, "tooMany"));
  return false;
}

/**
 * The tab's placement of each download: a path of its own in the workspace's `downloading`
 * folder, for the application that last used the tab when the download started. With no such
 * application, the download is cancelled.
 */
export function placeDownloads(given: DownloadOptions): PlaceDownload {
  const { limits = DOWNLOAD_LIMITS, writers = fileWriters } = given;
  const options = { ...given, limits, writers };
  const downloading = downloadingIn(options.folder);
  const { fileBytes, atOnce, room } = options.limits;
  const started = new Map<number, number>();
  const comingNow: Coming[] = [];
  const inTurn = oneKeepAtATime(options.underWay);
  return (download) => {
    const application = options.tabUser(download.tabId);
    if (application === undefined) return undefined;
    const { name } = download;
    if (writers.refuses(application)) {
      // Written only when the delete fails.
      void note(options, application, notKept(name));
      return undefined;
    }
    if (!startsAnother(options, started, application, download)) return undefined;
    if (download.total > fileBytes) {
      void note(options, application, notKept(name, "tooLarge"));
      return undefined;
    }
    const free = diskFree(downloading);
    // The oldest, which a newer download stops, no longer counts against the disk.
    const oldest = comingNow.length >= atOnce ? comingNow[0] : undefined;
    const staying = oldest === undefined ? comingNow : comingNow.slice(1);
    if (free === undefined || free - owedBy(staying, fileBytes) - fileBytes < room.free) {
      // With no place to come into, the feed says the download was not saved.
      void note(options, application, notKept(name, free === undefined ? undefined : "disk"));
      return undefined;
    }
    if (oldest !== undefined) stopFor(comingNow, oldest, "displaced");
    const coming: Coming = { stop: download.stop, bytes: 0, why: undefined };
    comingNow.push(coming);
    const over = writers.coming(application, download.stop);
    const path = join(downloading, randomUUID());
    return {
      path,
      came: (bytes) => {
        coming.bytes = bytes;
        if (bytes > fileBytes) stopFor(comingNow, coming, "tooLarge");
      },
      ended: (completed, bytes) => {
        over();
        const at = comingNow.indexOf(coming);
        if (at !== -1) comingNow.splice(at, 1);
        // A file can come whole between two reports of its progress.
        const why = coming.why ?? (bytes > fileBytes ? "tooLarge" : undefined);
        const whole = completed && why === undefined;
        const from = whole ? setWhole(options.folder, application, path, name) : path;
        const came = { application, path: from, name, completed, why };
        inTurn(() => keep(options, came, () => owedBy(comingNow, fileBytes)));
      },
    };
  };
}
