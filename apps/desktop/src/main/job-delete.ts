// The person's delete of an application, with its turn, its pages in the browser and its files.
import { rm } from "node:fs/promises";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { deletedIn, deleteApplication, ownAddresses } from "@applycalm/core/delete";
import { type BrowserWindow, type WebContents, webContents } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { downloadingIn } from "./downloads.ts";
import { fileWriters } from "./file-writers.ts";
import type { HeldLines } from "./held-lines.ts";
import { handle } from "./ipc.ts";
import type { JobRuns } from "./job-run.ts";
import { isOwnPage } from "./own-page.ts";
import type { Workspace } from "./workspace.ts";

export interface DeleteServices {
  readonly runs: Pick<JobRuns, "remove" | "browserActivity">;
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  readonly held: Pick<HeldLines, "betweenNotes">;
  /** The app's first tab, which `currentTab` says nothing of until it is made. */
  readonly tab: () => WebContents;
  readonly currentTab: () => object | null;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** Reports what was left behind once the application itself is gone. */
  readonly failed: (error: unknown) => void;
}

/** Every page of the browser: the first tab once it is made, and each tab opened from one. */
const pagesOf = ({ tab, currentTab }: DeleteServices): WebContents[] => [
  ...(currentTab() === null ? [] : [tab()]),
  ...webContents.getAllWebContents().filter((page) => tabOwners.isChild(page.id)),
];

/** Empties the first tab and closes the others, each only when it `shows` the deleted application. */
async function closePages(pages: readonly WebContents[], shows: (page: WebContents) => boolean) {
  for (const page of pages) {
    // Another application's turn can take the first tab as this one lets go of it.
    if (page.isDestroyed() || tabOwners.ownerOf(page.id) !== undefined || !shows(page)) continue;
    if (tabOwners.isChild(page.id)) page.close();
    else await emptyPage(page);
  }
}

export function serveDelete(window: BrowserWindow, services: DeleteServices): void {
  const { runs, workspace, folder, held, changed, failed } = services;
  handle(window, CHANNELS.deleteApplication, ApplicationIdSchema, async (given) => {
    const id = Number(given);
    // What the agent fills is this application's. A tab that is the person's can be anywhere.
    const activity = runs.browserActivity();
    const drives = typeof activity === "object" && activity.application === given;
    let turned: ReadonlySet<number> = new Set();
    let own: readonly string[] = [];
    // The next start empties this folder too, and an export of the workspace leaves it out.
    const aside = deletedIn(downloadingIn(folder), id);
    // A form dropped with the application writes its end first, while its run is still there.
    await runs.remove(id, async () => {
      if (drives) turned = tabOwners.tabsOfOwner(id);
      own = await workspace(ownAddresses(id));
      await fileWriters.erase(id, () =>
        held.betweenNotes(() => workspace(deleteApplication(folder, id, aside))),
      );
    });
    changed(id);
    await rm(aside, { recursive: true, force: true }).catch(failed);
    const shows = (page: WebContents) => turned.has(page.id) || isOwnPage(page.getURL(), own);
    await closePages(pagesOf(services), shows).catch(failed);
  });
}
