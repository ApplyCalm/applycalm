// The button of a site card that opens the page it asks about, for the app's page and a phone. The
// page gets a tab of its own beside the agent's, so the agent's tab stays where it is.
import { resolverOf } from "@applycalm/browser-engine/resolver";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { AskedSiteSchema } from "../shared/asked-site.ts";
import { askedAddress } from "./asked-site.ts";
import { checkStill } from "./asker.ts";
import { handle } from "./ipc.ts";
import type { KeptTabs } from "./kept-tabs.ts";
import type { OpenNow } from "./open-now.ts";
import type { Workspace } from "./workspace.ts";

interface Tabs {
  readonly tabs: Pick<KeptTabs<BrowserTab>, "persons">;
  /** What each set of tabs told last. */
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  readonly comes: OpenNow["comes"];
  readonly follow: () => void;
}

export function serveAskedSite(
  window: BrowserWindow,
  workspace: Workspace,
  { tabs, states, open, comes, follow }: Tabs,
): void {
  /** The page opened for each card. A site may give it another address than the card's. */
  const opened = new Map<string, number>();
  handle(window, CHANNELS.openAskedSite, AskedSiteSchema, async (card, asker) => {
    const application = Number(card.application);
    // Your turn asks as it goes to the address that opens the application beside its list.
    if (asker.phone === undefined && !(await comes(application))) return false;
    // Asked for once the card is known to wait, so no other one makes tabs.
    const resolve = async (host: string) =>
      window.isDestroyed() ? [] : resolverOf(tabs.persons(application).page.session)(host);
    const address = await askedAddress(workspace, card, resolve);
    checkStill(asker);
    // The person may have left this application or quit meanwhile. A phone shows it by itself.
    if (address === undefined || window.isDestroyed()) return false;
    if (asker.phone === undefined && open() !== application) return false;
    const tab = tabs.persons(application);
    follow();
    const key = `${card.application} ${card.asked}`;
    const pages = () => states.get(tab)?.tabs ?? [];
    const shows = ({ id, address: now }: { readonly id: number; readonly address: string }) =>
      id === opened.get(key) || now === address.href;
    const there = pages().find(shows);
    if (there !== undefined) {
      // A form the person sends there is this application's, as in a tab opened for the card.
      tabOwners.markAsked(there.id, { application, address: address.href });
      tab.show(pages().indexOf(there));
      return true;
    }
    const before = new Set(pages().map(({ id }) => id));
    const opening = tab.openSource(address, application, address.href);
    // The last one, as tabs that opened no page yet told of none and have a blank first one.
    const page = pages().findLast(({ id }) => !before.has(id));
    // Known at once, so a second press while the page loads shows this one.
    if (page !== undefined) opened.set(key, page.id);
    return opening;
  });
}
