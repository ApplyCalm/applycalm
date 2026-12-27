// The person's delete of an application, with its turn, its pages in the browser and its files.
import { rm } from "node:fs/promises";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { ownPage } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { sweepOriginals } from "@applycalm/core/cv-originals";
import { deletedIn, deleteApplication, ownAddresses, wipeDeleted } from "@applycalm/core/delete";
import { familyOf } from "@applycalm/core/fork-hold";
import { type BrowserWindow, type WebContents, webContents } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { USAGE_CHANNELS } from "../shared/usage.ts";
import { downloadingIn } from "./downloads.ts";
import { fileWriters } from "./file-writers.ts";
import type { HeldLines } from "./held-lines.ts";
import { handle } from "./ipc.ts";
import type { JobRuns } from "./job-run.ts";
import { markDrafts } from "./job-stash.ts";
import type { Workspace } from "./workspace.ts";

export interface DeleteServices {
  readonly runs: Pick<JobRuns, "remove" | "line">;
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  readonly held: Pick<HeldLines, "betweenNotes">;
  /** The first tab of each set of tabs, once it is made. */
  readonly pages: () => readonly WebContents[];
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** Reports what was left behind once the application itself is gone. */
  readonly failed: (error: unknown) => void;
}

/** Every page of the browser: the first tabs, and each tab opened from one. */
const pagesOf = ({ pages }: DeleteServices): WebContents[] => [
  ...pages(),
  ...webContents.getAllWebContents().filter((page) => tabOwners.isChild(page.id)),
];

/**
 * Empties the first tabs and closes the others, each only when it shows a page of `application` or
 * was opened for it to look at, as from its site card, wherever that page went on to.
 */
async function closePages(
  pages: readonly WebContents[],
  application: number,
  addresses: readonly string[],
) {
  for (const page of pages) {
    if (page.isDestroyed()) continue;
    const looked = tabOwners.sourceOf(page.id) === application;
    if (!looked && !ownPage(page, application, addresses)) continue;
    if (tabOwners.isChild(page.id)) page.close();
    else await emptyPage(page);
  }
}

export function serveDelete(window: BrowserWindow, services: DeleteServices): void {
  const { runs, workspace, folder, held, changed, failed } = services;
  handle(window, CHANNELS.deleteApplication, ApplicationIdSchema, async (given) => {
    const id = Number(given);
    let own: readonly string[] = [];
    let naming: readonly number[] = [];
    let family: readonly number[] = [];
    // The next start empties this folder too, and an export of the workspace leaves it out.
    const aside = deletedIn(downloadingIn(folder), id);
    // The next in the line may take its tab, so it waits until its pages are gone from there.
    const over = runs.line?.holds(id);
    try {
      // A form dropped with the application writes its end first, while its run is still there.
      await runs.remove(id, async () => {
        own = await workspace(ownAddresses(id));
        family = (await workspace(familyOf(id))).map((member) => member.id);
        await fileWriters.erase(id, () =>
          held.betweenNotes(async () => {
            naming = await workspace(deleteApplication(folder, id, aside));
          }),
        );
      });
      // The page reads its drafts again as it hears of the delete, so they are marked by then.
      await markDrafts({ workspace, folder, writers: fileWriters }).catch(failed);
      for (const application of new Set([id, ...naming, ...family])) changed(application);
      // Its counts lost their name with it.
      if (!window.isDestroyed()) window.webContents.send(USAGE_CHANNELS.changed);
      await rm(aside, { recursive: true, force: true }).catch(failed);
      await workspace(wipeDeleted).catch(failed);
      // A CV the person removed before goes with the last application that used it, and so its file.
      await workspace(sweepOriginals(folder)).catch(failed);
      await closePages(pagesOf(services), id, own).catch(failed);
    } finally {
      over?.();
    }
  });
}
