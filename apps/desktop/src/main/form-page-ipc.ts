// The buttons that open a page of an application's own: a site card's, and the form's once the
// browser holds it no more. Opening the form fills nothing. That takes the person's other press,
// which starts a fill as Hand back does (job-hand-back.ts).
import { personsUses } from "@applycalm/browser-engine/box-owner";
import { failedLoadOf } from "@applycalm/browser-engine/failed-load";
import { frameWatchOf } from "@applycalm/browser-engine/frames";
import { LOAD_LIMIT_MS } from "@applycalm/browser-engine/navigate";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { visitOf } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, WebContents } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { serveAskedSite } from "./asked-site-ipc.ts";
import type { ServedProfiles } from "./browser-profiles-ipc.ts";
import type { FormPress } from "../shared/sent-form.ts";
import { formOpen, type FormTab, openForm } from "./form-page.ts";
import { handle } from "./ipc.ts";
import type { KeptTabs } from "./kept-tabs.ts";
import type { OpenNow } from "./open-now.ts";
import type { Workspace } from "./workspace.ts";

interface Tabs {
  readonly tabs: Pick<KeptTabs<BrowserTab>, "of" | "persons">;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  readonly comes: OpenNow["comes"];
  readonly follow: () => void;
}

export interface FormPageOptions {
  /** Whether a turn of the application works, or was asked for and waits. */
  readonly goesOn: (application: number) => boolean;
  /** The browser profile the pages of each application open in. */
  readonly profiles: Pick<ServedProfiles, "of" | "resolveIn">;
  /** Tells the application's page to read it again. */
  readonly changed: (application: number) => void;
}

/** Opens an address in a tab as the person's own move. */
type Moves = (tab: BrowserTab, address: URL) => Promise<void>;

/** What the rest of the app asks of the page of an application's form. */
export interface FormPages {
  /** What the first tab of the application has of its form. */
  readonly formTab: (application: number) => FormTab | undefined;
  /** Opens the form's page, as its card's button does. */
  readonly openForm: (application: number) => Promise<FormPress>;
}

/** What the first tab of an application has of its form. */
function tabOf({ tabs }: Pick<Tabs, "tabs">, application: number): FormTab | undefined {
  const page = tabs.of(application)?.page;
  if (page === undefined || page.isDestroyed()) return undefined;
  const asked = tabOwners.askedOn(page.id);
  return {
    address: page.getURL(),
    visit: [visitOf(page), frameWatchOf(page).commits()],
    failed: failedLoadOf(page)() !== undefined,
    held: tabOwners.filledFor(page.id) === application,
    used: tabOwners.usedIn(page.id),
    ...(asked?.application === application ? { opened: asked.address } : {}),
  };
}

// Chromium gives -3, ERR_ABORTED, to a load that another one took the place of.
const ABORTED = -3;

/** Whether a page of the web comes to `page` next. One still on its way after a while counts. */
function comes(page: WebContents): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  // A new tab's own empty page can come before the one asked for.
  const came = (_event: unknown, url: string) => /^https?:/.test(url) && resolve(true);
  const failed = (...failure: [unknown, number, string, string, boolean]) => {
    const [, code, , , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) resolve(false);
  };
  const gone = () => resolve(false);
  page.on("did-navigate", came).on("did-fail-load", failed).once("destroyed", gone);
  const clock = setTimeout(() => resolve(true), LOAD_LIMIT_MS);
  return promise.finally(() => {
    clearTimeout(clock);
    if (page.isDestroyed()) return;
    page.off("did-navigate", came).off("did-fail-load", failed).off("destroyed", gone);
  });
}

function serveForm(
  window: BrowserWindow,
  workspace: Workspace,
  { tabs, open, comes: opened, follow, goesOn, changed, profiles }: Tabs & FormPageOptions,
  moves: Moves,
): FormPages {
  /** Shows the first tab, which the agent fills and whose form counts as the application's. */
  const first = (tab: BrowserTab) => {
    tab.show(0);
    follow();
    return tab;
  };
  /** The first tab of `application`, and how often the person used or moved it. */
  const usesOf = (application: number) => {
    const page = tabs.of(application)?.page;
    return page && !page.isDestroyed() ? `${page.id} ${personsUses(page)}` : undefined;
  };
  const opens = async (application: number) => {
    const before = usesOf(application);
    const pressed = await openForm(workspace, application, {
      // By the sign-ins its tab will have, with no tab made before the address is known to be good.
      resolve: profiles.resolveIn(profiles.of(application)),
      stands: () => !window.isDestroyed() && open() === application && !goesOn(application),
      shows: (form, sites) => {
        const [tab, has] = [tabs.of(application), tabOf({ tabs }, application)];
        // What they typed there since stays, as it would not after a second load.
        if (tab === undefined || has === undefined || !formOpen(form, sites, has)) return false;
        first(tab);
        return true;
      },
      moves: async (address, form) => {
        // What they sent the tab to during the lookup stays.
        if (usesOf(application) !== before) return true;
        const tab = first(tabs.persons(application));
        // Marked before it loads, so what ends the mark meanwhile stands. Once the person used the
        // page no other application takes its tab, as with the page of a site card (tabs-told.ts).
        tabOwners.movesOn(tab.page.id);
        tabOwners.markAsked(tab.page.id, { application, address: form });
        const came = comes(tab.page);
        await moves(tab, address);
        return came;
      },
    });
    changed(application);
    return pressed;
  };
  handle(window, CHANNELS.openForm, ApplicationIdSchema, async (id) => {
    // Your turn asks as it goes to the Workspace of the form.
    await opened(Number(id));
    return opens(Number(id));
  });
  return { openForm: opens, formTab: (application) => tabOf({ tabs }, application) };
}

export function serveJobPages(
  window: BrowserWindow,
  workspace: Workspace,
  tabs: Parameters<typeof serveAskedSite>[2] & Tabs & FormPageOptions,
  moves: Moves,
): FormPages {
  serveAskedSite(window, workspace, tabs);
  return serveForm(window, workspace, tabs, moves);
}
