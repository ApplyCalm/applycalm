// The person's delete of an application, with its turn, its pages in the browser and its files.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { deleteApplication } from "@applycalm/core/delete";
import { type BrowserWindow, webContents } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { downloadingIn } from "./downloads.ts";
import type { HeldLines } from "./held-lines.ts";
import { handle } from "./ipc.ts";
import type { JobRuns } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

export interface DeleteServices {
  readonly runs: Pick<JobRuns, "remove">;
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  readonly held: Pick<HeldLines, "betweenNotes">;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** Reports what was left behind once the application itself is gone. */
  readonly failed: (error: unknown) => void;
}

/** Empties the first tab and closes the others that show a page of the deleted application. */
async function closePages(tabs: ReadonlySet<number>) {
  for (const tab of tabs) {
    const page = webContents.fromId(tab);
    // Another application's turn can take the first tab as this one lets go of it.
    if (page === undefined || tabOwners.ownerOf(tab) !== undefined) continue;
    if (tabOwners.isChild(tab)) page.close();
    else await emptyPage(page);
  }
}

export function serveDelete(window: BrowserWindow, services: DeleteServices): void {
  const { runs, workspace, folder, held, changed, failed } = services;
  handle(window, CHANNELS.deleteApplication, ApplicationIdSchema, async (given) => {
    const id = Number(given);
    const tabs = tabOwners.tabsOfOwner(id);
    // The next start empties this folder too, and an export of the workspace leaves it out.
    const aside = join(downloadingIn(folder), `deleted-${String(id)}`);
    // A form dropped with the application writes its end first, while its run is still there.
    await runs.remove(id, () =>
      held.betweenNotes(() => workspace(deleteApplication(folder, id, aside))),
    );
    changed(id);
    await rm(aside, { recursive: true, force: true }).catch(failed);
    await closePages(tabs).catch(failed);
  });
}
