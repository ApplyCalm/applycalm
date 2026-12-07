// A file a page of the tab downloads goes into the `downloads` folder of the application whose turn
// last used the tab, and the feed names it (ARCHITECTURE §4.5). It is saved outside every
// application's folder while it comes, as T3 Code saves one, so no upload can read it half saved.
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { PlaceDownload } from "@applycalm/browser-engine/tab";
import { applicationFolder } from "@applycalm/core/applications";
import { type Download, downloadName, keepDownload, noteDownload } from "@applycalm/core/downloads";
import type { Workspace } from "./workspace.ts";

export interface DownloadOptions {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds every application's folder. */
  readonly folder: string;
  /** The application owning `tabId` (or the primary tab), or undefined when none is bound. */
  readonly tabUser: (tabId?: number) => number | undefined;
  readonly changed: (application: number) => void;
}

/** The folder of the workspace that holds each download while it comes. */
export const downloadingIn = (folder: string): string => join(folder, "downloading");

interface Came {
  readonly application: number;
  /** Where the tab saved it while it came. */
  readonly path: string;
  /** The page's name for it. */
  readonly name: string;
  readonly completed: boolean;
}

const notKept = (name: string): Download => ({ file: downloadName(name), kept: false });

/** Notes `download` in the feed of `application`. */
async function note(options: DownloadOptions, application: number, download: Download) {
  await options.workspace(noteDownload(application, download));
  options.changed(application);
}

/** Keeps a download that came whole in its application's folder, and notes it either way. */
async function keep(options: DownloadOptions, came: Came): Promise<void> {
  const { workspace, folder } = options;
  const { application, path, name } = came;
  try {
    // Before its job is recorded, the application has no folder to keep the file in.
    const dir = came.completed ? await workspace(applicationFolder(application)) : null;
    // A file the folder cannot take, as on a full disk, is not kept, and the feed says so.
    const file =
      dir === null
        ? undefined
        : await keepDownload(path, join(folder, dir), name).catch(() => undefined);
    await note(options, application, file === undefined ? notKept(name) : { file, kept: true });
  } finally {
    await rm(path, { force: true });
  }
}

/**
 * The tab's placement of each download: a path of its own in the workspace's `downloading`
 * folder, for the application that last used the tab when the download started. With no such
 * application, the download is cancelled.
 */
export function placeDownloads(options: DownloadOptions): PlaceDownload {
  const downloading = downloadingIn(options.folder);
  return (name, tabId) => {
    const application = options.tabUser(tabId);
    if (application === undefined) return undefined;
    try {
      mkdirSync(downloading, { recursive: true });
    } catch {
      // With no place to come into, the download is cancelled, and the feed says it was not saved.
      void note(options, application, notKept(name));
      return undefined;
    }
    const path = join(downloading, randomUUID());
    return {
      path,
      ended: (completed) => void keep(options, { application, path, name, completed }),
    };
  };
}
