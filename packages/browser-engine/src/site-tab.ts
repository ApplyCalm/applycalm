// Makes the view of each tab of a site and what a tab gives a page it opens. No other window or view
// of the app runs a script in a page's frames, as `electron-security.test.ts` checks.
import { WebContentsView } from "electron";

/** The saved profile's session, so sign-ins survive a restart (ARCHITECTURE §4.1). */
export const PROFILE_PARTITION = "persist:applycalm-profile-1";

export interface SiteTabOptions {
  /**
   * What Electron offers the person beside the second box a page opens and each after it, in their
   * language: to have the next ones closed with Cancel unseen.
   */
  readonly noMoreBoxes: () => string;
  /** Where the built press-reader.ts is, which tells what the person pressed as they send a form. */
  readonly pressReader?: string;
}

/** What the page of every tab has, one a page opened too. */
const everyTab = ({ noMoreBoxes, pressReader }: SiteTabOptions) => ({
  // Lets the person stop a page that opens box after box, which would keep them from the window.
  safeDialogs: true,
  safeDialogsMessage: noMoreBoxes(),
  ...(pressReader === undefined ? {} : { preload: pressReader }),
  // Runs that one script in the page's frames too, where many sites have their form. With the locks
  // below it gives no frame Node.js.
  nodeIntegrationInSubFrames: true,
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
});

export const isolatedView = (options: SiteTabOptions) =>
  new WebContentsView({
    webPreferences: {
      ...everyTab(options),
      partition: PROFILE_PARTITION,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

/** What a page that a tab opens gets beside the locks of its opener, which Electron gives it. */
export const openedBy = (options: SiteTabOptions) => ({ webPreferences: everyTab(options) });
