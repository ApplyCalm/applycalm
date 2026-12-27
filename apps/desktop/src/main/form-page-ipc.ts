// The buttons that open a page of an application's own: a site card's, and the form's once the
// browser holds it no more. Opening the form fills nothing. That takes the person's other press,
// which starts a fill as Hand back does (job-hand-back.ts).
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { resolverOf } from "@applycalm/browser-engine/resolver";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { confirmedSite } from "@applycalm/core/runs";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { serveAskedSite } from "./asked-site-ipc.ts";
import { formAddress } from "./form-page.ts";
import { handle } from "./ipc.ts";
import type { KeptTabs } from "./kept-tabs.ts";
import type { Workspace } from "./workspace.ts";

interface Tabs {
  readonly tabs: Pick<KeptTabs<BrowserTab>, "of" | "persons">;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  readonly follow: () => void;
}

/** Opens an address in a tab as the person's own move. */
type Moves = (tab: BrowserTab, address: URL) => Promise<void>;

function serveForm(
  window: BrowserWindow,
  workspace: Workspace,
  { tabs, open, follow }: Tabs,
  moves: Moves,
): void {
  handle(window, CHANNELS.openForm, ApplicationIdSchema, async (id) => {
    const application = Number(id);
    // The person may leave this application or quit while the address is read or looked up.
    const here = () => !window.isDestroyed() && open() === application;
    const { sites } = await workspace(confirmedSite(application));
    if (!here()) return false;
    const shown = tabs.of(application);
    if (shown !== undefined && onConfirmedSite(shown.page.getURL(), sites)) {
      // What they typed there since stays, as it would not after a second load.
      shown.show(0);
      follow();
      return true;
    }
    const resolve = async (host: string) =>
      window.isDestroyed() ? [] : resolverOf(tabs.persons(application).page.session)(host);
    const address = await formAddress(workspace, application, resolve);
    if (address === undefined || !here()) return false;
    const tab = tabs.persons(application);
    follow();
    await moves(tab, address);
    return true;
  });
}

export function serveJobPages(
  window: BrowserWindow,
  workspace: Workspace,
  tabs: Parameters<typeof serveAskedSite>[2] & Tabs,
  moves: Moves,
): void {
  serveAskedSite(window, workspace, tabs);
  serveForm(window, workspace, tabs, moves);
}
