// The person's close of a browser tab. The first one is the agent's, so only its page goes and the tab
// stays, empty, for the next one (ARCHITECTURE §4.5).
import type { WebContents, WebContentsView } from "electron";
import { emptyPage, pageName } from "./first-page.ts";
import { arrange, pageOf, type TabViews } from "./tab-views.ts";

export interface ClosableTabs extends TabViews {
  shown: number;
  /** Whether the person closed the first tab's page, and no other was asked for there since. */
  closed: boolean;
}

/** Whether the first tab has no page since the person closed the one it had. */
export function isEmptied({ closed, views: [first] }: ClosableTabs): boolean {
  const page = first && pageOf(first);
  return closed && page !== undefined && pageName(page).address === "";
}

/** The tab to show in place of the one that stood at `index`: the next one, or else the last. */
export const besideOf = ({ views }: TabViews, index: number): number =>
  Math.min(index, views.length - 1);

/** The page that opened each tab, where one did. A closing tab's view has lost its own page. */
const openers = new WeakMap<WebContentsView, WebContents>();

export const openedFrom = (view: WebContentsView, opener: WebContents): void =>
  void openers.set(view, opener);

/**
 * The tab to show once that of `view`, which stood at `index`, is gone: the one whose page opened it,
 * as a sign-in window closes by itself, or else the one beside it.
 */
export function afterClosed(tabs: ClosableTabs, view: WebContentsView, index: number): number {
  const opener = openers.get(view);
  const at = opener === undefined ? -1 : tabs.views.findIndex((one) => pageOf(one) === opener);
  return at < 0 || (at === 0 && isEmptied(tabs)) ? besideOf(tabs, index) : at;
}

/** Closes the page of the first tab, as a browser closes a tab, and shows the one beside it. */
async function emptyFirst(
  tabs: ClosableTabs,
  report: () => void,
  over?: AbortSignal,
): Promise<void> {
  const page = tabs.views[0] && pageOf(tabs.views[0]);
  if (page === undefined || page.isDestroyed()) return;
  // Set first, as the person can ask for another address before the page is gone.
  tabs.closed = true;
  await emptyPage(page, over).catch((cause: unknown) => {
    // An address asked for meanwhile takes the empty page's place.
    if (!tabs.closed) return;
    tabs.closed = false;
    throw cause;
  });
  if (tabs.shown === 0 && isEmptied(tabs)) tabs.shown = besideOf(tabs, 1);
  arrange(tabs);
  report();
}

/**
 * Closes the page `id`, with its tab when a page opened that. A first page not gone once `over`
 * aborts stays, and this fails.
 */
export async function closePage(
  tabs: ClosableTabs,
  id: number,
  report: () => void,
  over?: AbortSignal,
): Promise<void> {
  const [first, ...others] = tabs.views.map(pageOf);
  if (first?.id === id) await emptyFirst(tabs, report, over);
  else others.find((page) => page?.id === id)?.close();
}
