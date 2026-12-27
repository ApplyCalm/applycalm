// The button of a site card that opens the page it asks about, for the app's page and a phone. The
// page gets a tab of its own beside the agent's, so the agent's tab stays where it is.
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { AskedSiteSchema } from "../shared/asked-site.ts";
import { askedAddress } from "./asked-site.ts";
import { handle } from "./ipc.ts";
import type { KeptTabs } from "./kept-tabs.ts";
import type { Workspace } from "./workspace.ts";

interface Tabs {
  readonly tabs: Pick<KeptTabs<BrowserTab>, "persons">;
  /** What each set of tabs told last. */
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  readonly follow: () => void;
}

export function serveAskedSite(
  window: BrowserWindow,
  workspace: Workspace,
  { tabs, states, open, follow }: Tabs,
): void {
  handle(window, CHANNELS.openAskedSite, AskedSiteSchema, async (card, { phone }) => {
    const address = await askedAddress(workspace, card);
    const application = Number(card.application);
    // The person may have left this application or quit meanwhile. A phone shows it by itself.
    if (address === undefined || window.isDestroyed()) return false;
    if (phone === undefined && open() !== application) return false;
    const tab = tabs.persons(application);
    follow();
    const at = states.get(tab)?.tabs.findIndex((one) => one.address === address.href) ?? -1;
    if (at < 0) return tab.openSource(address, application);
    tab.show(at);
    return true;
  });
}
