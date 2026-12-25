// What the browser does with an application's pages as the person gives it another profile, or
// removes one (ARCHITECTURE §4.1). A page cannot change its session, so it opens again in another tab.
import { emptyPage, preparing } from "@applycalm/browser-engine/first-page";
import { opensAgain } from "@applycalm/browser-engine/form-answers";
import { lastOpened } from "@applycalm/browser-engine/page-owners";
import { stillSending } from "@applycalm/browser-engine/send-watch";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { movesTabs, type MovesTabs, type TabsBrowser } from "./profile-tabs.ts";

export interface ProfilePages extends MovesTabs {
  /** Closes every tab in the profile `profile`, which the person removed. */
  readonly close: (profile: string) => void;
}

type Browser = Omit<TabsBrowser<BrowserTab>, "loading" | "empty" | "again" | "sending">;

export function profilePages(browser: Browser): ProfilePages {
  const { tabs, follow } = browser;
  const moves = movesTabs({
    ...browser,
    loading: ({ page }) =>
      !page.isDestroyed() && (preparing(page) || page.isLoading())
        ? (lastOpened(page) ?? "")
        : undefined,
    empty: async ({ page }) => {
      if (!page.isDestroyed()) await emptyPage(page);
    },
    again: opensAgain,
    sending: stillSending,
  });
  return {
    ...moves,
    close: (profile) => {
      tabs.leave(profile);
      follow();
    },
  };
}
