// The buttons that open a page of an application's own: a site card's, and the form's once the
// browser holds it no more. Opening the form fills nothing. That takes the person's other press,
// which starts a fill as Hand back does (job-hand-back.ts).
import { partitionOf } from "@applycalm/browser-engine/browser-profiles";
import { resolverOf } from "@applycalm/browser-engine/resolver";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { type BrowserWindow, session } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { serveAskedSite } from "./asked-site-ipc.ts";
import type { ServedProfiles } from "./browser-profiles-ipc.ts";
import { type FormTab, openForm, sameForm } from "./form-page.ts";
import { handle } from "./ipc.ts";
import type { KeptTabs } from "./kept-tabs.ts";
import type { Workspace } from "./workspace.ts";

interface Tabs {
  readonly tabs: Pick<KeptTabs<BrowserTab>, "of" | "persons">;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  readonly follow: () => void;
}

export interface FormPageOptions {
  /** Whether a turn of the application works, or was asked for and waits. */
  readonly goesOn: (application: number) => boolean;
  /** The browser profile the pages of each application open in. */
  readonly profiles: Pick<ServedProfiles, "of">;
  /** Tells the application's page to read it again. */
  readonly changed: (application: number) => void;
}

/** Opens an address in a tab as the person's own move. */
type Moves = (tab: BrowserTab, address: URL) => Promise<void>;

/** What the first tab of an application has of its form. */
export function formTab({ tabs }: Pick<Tabs, "tabs">, application: number): FormTab | undefined {
  const page = tabs.of(application)?.page;
  if (page === undefined || page.isDestroyed()) return undefined;
  return { held: tabOwners.turnOf(page.id) !== undefined, address: page.getURL() };
}

function serveForm(
  window: BrowserWindow,
  workspace: Workspace,
  { tabs, open, follow, goesOn, changed, profiles }: Tabs & FormPageOptions,
  moves: Moves,
): void {
  /** Where each form's own address led, as a site may send it on to another one. */
  const led = new Map<number, string>();
  /** Shows the first tab, which the agent fills and whose form counts as the application's. */
  const first = (tab: BrowserTab) => {
    tab.show(0);
    follow();
    return tab;
  };
  handle(window, CHANNELS.openForm, ApplicationIdSchema, async (id) => {
    const application = Number(id);
    const pressed = await openForm(workspace, application, {
      // By the sign-ins its tab will have, with no tab made before the address is known to be good.
      resolve: resolverOf(session.fromPartition(partitionOf(profiles.of(application)))),
      stands: () => !window.isDestroyed() && open() === application && !goesOn(application),
      shows: (form) => {
        const tab = tabs.of(application);
        const at = tab?.page.getURL() ?? "";
        // What they typed there since stays, as it would not after a second load.
        if (tab === undefined || !(sameForm(form, at) || led.get(application) === at)) return false;
        first(tab);
        return true;
      },
      moves: async (address) => {
        const tab = first(tabs.persons(application));
        await moves(tab, address);
        // The load has only begun, and the card says that the page is open once it is.
        const { page } = tab;
        if (page.isDestroyed()) return;
        page.once("did-navigate", (_event, url) => {
          led.set(application, url);
          changed(application);
        });
      },
    });
    changed(application);
    return pressed;
  });
}

export function serveJobPages(
  window: BrowserWindow,
  workspace: Workspace,
  tabs: Parameters<typeof serveAskedSite>[2] & Tabs & FormPageOptions,
  moves: Moves,
): void {
  serveAskedSite(window, workspace, tabs);
  serveForm(window, workspace, tabs, moves);
}
