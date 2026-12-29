// What the browser does with an application's pages as the person gives it another profile, or
// clears or removes one (ARCHITECTURE §4.1). A page cannot change its session, so it opens again in
// another tab.
import { once } from "node:events";
import { emptyPage, preparing } from "@applycalm/browser-engine/first-page";
import { opensAgain } from "@applycalm/browser-engine/form-answers";
import { lastOpened } from "@applycalm/browser-engine/page-owners";
import { mayDropForm, stillSending } from "@applycalm/browser-engine/send-watch";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { webContents } from "electron";
import type { ProfilePage } from "./job-page-close.ts";
import { type ClosesPages, openPage } from "./page-close-ipc.ts";
import { movesTabs, type MovesTabs, type TabsBrowser, whose } from "./profile-tabs.ts";
import { isBlank, type States } from "./tabs-told.ts";

export interface ProfilePages extends MovesTabs {
  /** Closes every tab in the profile `profile`, which the person removed. */
  readonly close: (profile: string) => void;
  /** Every page in the profile `profile`, those of an application that waits too. */
  readonly in: (profile: string) => readonly ProfilePage[];
}

interface Browser
  extends
    Omit<TabsBrowser<BrowserTab>, "states" | "loading" | "empty" | "again" | "sending">,
    Pick<ClosesPages, "personUses"> {
  readonly states: States;
}

/** The pages of the tabs `tab`. The first one counts while it has none, as a turn may work there. */
function pagesOf(browser: Browser, tab: BrowserTab): ProfilePage[] {
  const state = browser.states.get(tab);
  const first = { id: tab.page.id, empty: state === undefined || state.emptied === true };
  const [, ...others] = state?.tabs ?? [];
  const rest = others.map((one) => ({ id: one.id, empty: isBlank(one) }));
  return [...rest, first].flatMap(({ id, empty }) => {
    const [page, contents] = [openPage(browser, tab, id), webContents.fromId(id)];
    if (page === undefined || contents === undefined) return [];
    const close: typeof page.close = async (over) => {
      const stays = await page.close(over);
      // Its last words to the site's store come before that is deleted.
      if (id !== tab.page.id && !contents.isDestroyed())
        await once(contents, "destroyed", { signal: over });
      return stays;
    };
    // Its data goes too, so a form that may still follow its file keeps the page as well.
    const sending = () => mayDropForm(id);
    return [{ tab: id, application: whose(id), empty, page: { ...page, close, sending } }];
  });
}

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
    in: (profile) =>
      tabs
        .all()
        .filter((tab) => tab.profile === profile)
        .flatMap((tab) => pagesOf(browser, tab)),
    close: (profile) => {
      tabs.leave(profile);
      follow();
    },
  };
}
