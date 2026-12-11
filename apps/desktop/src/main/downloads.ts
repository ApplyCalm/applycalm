// A file a page of the tab downloads goes into the `downloads` folder of the application whose turn
// last used the tab, and the feed names it (ARCHITECTURE §4.5). It is saved outside every
// application's folder while it comes, as T3 Code saves one, so no upload can read it half saved.
// Limits keep what a page's downloads take of the disk bounded: each file's bytes, how many come
// at once, and how many an application's pages start in one launch, and its folder's room.
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { ComingDownload, PlaceDownload } from "@applycalm/browser-engine/tab";
import { applicationFolder } from "@applycalm/core/applications";
import {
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

/** The limits the app holds to. */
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
}

/** The options with the limits they hold to. */
type Placing = DownloadOptions & { readonly limits: DownloadLimits };

/** The folder of the workspace that holds each download while it comes. */
export const downloadingIn = (folder: string): string => join(folder, "downloading");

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

/** Notes `download` in the feed of `application`. */
async function note(options: DownloadOptions, application: number, download: Download) {
  await options.workspace(noteDownload(application, download));
  options.changed(application);
}

/** Keeps a download in its application's folder when it came whole and has room there. */
async function kept(options: Placing, came: Came): Promise<Download> {
  const { application, path, name } = came;
  if (!came.completed || came.why !== undefined) return notKept(name, came.why);
  // Before its job is recorded, the application has no folder to keep the file in.
  const dir = await options.workspace(applicationFolder(application));
  if (dir === null) return notKept(name);
  const target = join(options.folder, dir);
  try {
    const full = await noRoom(path, target, options.limits.room);
    if (full !== undefined) return notKept(name, full);
    return { file: await keepDownload(path, target, name), kept: true };
  } catch {
    // A file the folder cannot take, as on a full disk, is not kept, and the feed says so.
    return notKept(name);
  }
}

/**
 * Keeps a download that came whole in its application's folder, and notes it either way, once
 * nothing of it is left coming.
 */
async function keep(options: Placing, came: Came): Promise<void> {
  let download: Download;
  try {
    download = await kept(options, came);
  } finally {
    await rm(came.path, { force: true });
  }
  await note(options, came.application, download);
}

/** One download that is still coming, and why a limit stopped it, once one did. */
interface Coming {
  readonly stop: () => void;
  why: DownloadWhy | undefined;
}

/** Stops `coming` for `why`, once. */
function stopFor(coming: Coming, why: DownloadWhy): void {
  if (coming.why !== undefined) return;
  coming.why = why;
  coming.stop();
}

/**
 * Whether the application's pages may start one more download in this launch. The first past the
 * limit is noted; the ones after it are cancelled with no note, as each note rewrites the run.
 */
function startsAnother(
  options: Placing,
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
  const options: Placing = { ...given, limits: given.limits ?? DOWNLOAD_LIMITS };
  const downloading = downloadingIn(options.folder);
  const { fileBytes, atOnce } = options.limits;
  const started = new Map<number, number>();
  const comingNow: Coming[] = [];
  return (download) => {
    const application = options.tabUser(download.tabId);
    if (application === undefined) return undefined;
    if (!startsAnother(options, started, application, download)) return undefined;
    const { name } = download;
    if (download.total > fileBytes) {
      void note(options, application, notKept(name, "tooLarge"));
      return undefined;
    }
    try {
      mkdirSync(downloading, { recursive: true });
    } catch {
      // With no place to come into, the download is cancelled, and the feed says it was not saved.
      void note(options, application, notKept(name));
      return undefined;
    }
    // A stopped download leaves the count at once, though its end comes later.
    const oldest = comingNow.length >= atOnce ? comingNow.shift() : undefined;
    if (oldest !== undefined) stopFor(oldest, "displaced");
    const coming: Coming = { stop: download.stop, why: undefined };
    comingNow.push(coming);
    const path = join(downloading, randomUUID());
    return {
      path,
      came: (bytes) => {
        if (bytes > fileBytes) stopFor(coming, "tooLarge");
      },
      ended: (completed, bytes) => {
        const at = comingNow.indexOf(coming);
        if (at !== -1) comingNow.splice(at, 1);
        // A file can come whole between two reports of its progress.
        const why = coming.why ?? (bytes > fileBytes ? "tooLarge" : undefined);
        void keep(options, { application, path, name, completed, why });
      },
    };
  };
}
