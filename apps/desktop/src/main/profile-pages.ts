// What the browser does with an application's pages as the person gives it another profile, or
// removes one (ARCHITECTURE §4.1). A page cannot change its session, so it opens again in another tab.
import { childPagesOf } from "@applycalm/browser-engine/child-tabs";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import type { KeptTabs } from "./kept-tabs.ts";

export interface ProfilePages {
  /**
   * Takes the pages of `application`, or with none of a new one, out of the profile they are in
   * once `change` gave it another. Answers with what opens its page again there.
   */
  readonly move: (
    application: number | undefined,
    change: () => Promise<void>,
  ) => Promise<() => Promise<void>>;
  /** Closes every tab in the profile `profile`, which the person removed. */
  readonly close: (profile: string) => void;
}

interface Browser {
  readonly tabs: KeptTabs<BrowserTab>;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  readonly follow: () => void;
  /** Makes a move of the person's in the tabs `tab`. */
  readonly byPerson: (
    move: () => void | Promise<void>,
    how: { readonly tab: BrowserTab },
  ) => Promise<void>;
}

/** The site a tab shows, or nothing for one that shows none. */
function siteOn(page: WebContents): URL | undefined {
  const address = page.isDestroyed() ? undefined : URL.parse(page.getURL());
  return address?.protocol === "https:" || address?.protocol === "http:" ? address : undefined;
}

export function profilePages({ tabs, now, open, follow, byPerson }: Browser): ProfilePages {
  return {
    move: async (application, change) => {
      const from = tabs.onShow(application, application === open() ? now() : undefined);
      const address = from === undefined ? undefined : siteOn(from.page);
      const opened = (from === undefined ? [] : childPagesOf(from.page)).filter(
        ({ id }) => (tabOwners.ownerOf(id) ?? tabOwners.sourceOf(id)) === application,
      );
      await change();
      for (const page of opened) if (!page.isDestroyed()) page.close();
      if (from !== undefined && !from.page.isDestroyed()) await emptyPage(from.page);
      follow();
      return async () => {
        if (address === undefined) return;
        const tab = tabs.persons(application);
        follow();
        await byPerson(() => tab.open(address), { tab });
      };
    },
    close: (profile) => {
      tabs.leave(profile);
      follow();
    },
  };
}
