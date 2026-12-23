import type { TabState } from "../../shared/browser.ts";

/**
 * The tab on show, or nothing while it has no page yet, as when a result opened after launch leaves
 * the first tab waiting. A first page that failed or crashed can leave no address, and the pane says
 * so of it.
 */
export const tabWithPage = (tab: TabState | undefined): TabState | undefined =>
  tab?.address === "" && !tab.loading && tab.failed === undefined && tab.crashed === undefined
    ? undefined
    : tab;
