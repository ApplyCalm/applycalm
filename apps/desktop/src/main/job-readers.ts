// Per-application page reader lifecycle: keeps one active reader while preserving each
// application's named hosts across application switches (ARCHITECTURE §4.4, Next 42).
import { dropForms } from "@applycalm/browser-engine/held";
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

export interface ReaderManager {
  readonly currentApplication: () => number | undefined;
  /** The application owning `tabId`, a tab a page opened, or else the first tab's last user. */
  readonly userOf: (tabId?: number) => number | undefined;
  /**
   * The application whose Send it may send a form held on `tabId`: while an application's turn
   * starts on the first tab, only that one, as its agent drops every form held once it has the task
   * (Next 342).
   */
  readonly sendsOn: (tabId: number) => number | undefined;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Gives the tab `application`'s turn opened back to the application that had it before. */
  readonly giveBack: (application: number) => void;
  /** Names `application` the tab's last user no more, nor gives the tab back to it, as it left work. */
  readonly forget: (application: number) => void;
  /** Gives `application`, back at work, the tabs it left with that no other used since. */
  readonly returns: (application: number) => void;
  /** Keeps the tab lent to `application` its own after its turn, as a form on its line came from it. */
  readonly keep: (application: number) => void;
  /**
   * The start of `application`'s turn ended, as its harness handed its agent the task or the turn
   * ended first. With `takes`, its agent takes the tab its tools opened, so every form held drops.
   */
  readonly startEnded: (application: number, takes: boolean) => void;
}

// One reader at a time, each application's named hosts kept across switches.
function oneReader() {
  const hostsByApp = new Map<number, Set<string>>();
  let reading: { readonly application: number; readonly reader: PageReader } | undefined;
  return async (page: WebContents, application: number) => {
    if (reading?.application === application) return reading.reader;
    // A form held for another application stays on its line until this turn's harness hands the
    // agent the task, which drops it, so a harness that fails before then leaves it (§4.4).
    if (reading !== undefined) {
      hostsByApp.set(reading.application, new Set(reading.reader.namedHosts()));
      await reading.reader.close();
    }
    reading = {
      application,
      reader: pageReaderFor(page, READ_LIMIT_MS, hostsByApp.get(application) ?? [], application),
    };
    return reading.reader;
  };
}

/**
 * Keeps one reader at a time while preserving named hosts per application across switches, and
 * tells `changed` of each application the tab passes from or to, as its held forms' Send it waits
 * while another application's turn has the tab (Next 340).
 */
export function readerManager(
  tab: () => WebContents,
  changed: (application: number) => void,
): ReaderManager {
  const open = oneReader();
  let user: number | undefined;
  let lent: { readonly from: number; readonly to: number } | undefined;
  // The application whose turn starts on the tab, until its harness hands its agent the task.
  let starting: number | undefined;
  // Each application with a tab a page opened hears a turn's start began or ended, as its forms
  // there wait meanwhile (Next 342).
  const tell = () => {
    for (const owner of tabOwners.childOwners()) changed(owner);
  };
  const bind = (application: number) => {
    tabOwners.bindPrimary(tab().id, application);
    const before = user;
    user = application;
    if (before === application) return;
    if (before !== undefined) changed(before);
    changed(application);
  };
  // Lent by the application that has the tab, not one that left work since it last used it.
  const lend = (application: number) => {
    const from = tabOwners.ownerOf(tab().id);
    lent = from === undefined || from === application ? undefined : { from, to: application };
    // Told once the start is noted, so an application that reads its forms then finds them waiting.
    const begins = starting === undefined;
    starting = application;
    bind(application);
    if (begins) tell();
  };
  const userOf = (tabId?: number) =>
    tabId !== undefined && tabOwners.isChild(tabId) ? tabOwners.ownerOf(tabId) : user;
  return {
    currentApplication: () => user,
    userOf,
    sendsOn: (tabId) => starting ?? userOf(tabId),
    readerFor: async (application: number) => {
      const page = tab();
      // Lent before the reader it had closes, so a Send it pressed meanwhile finds the tab lent.
      lend(application);
      return open(page, application);
    },
    // The reader stays until the next turn asks for one, as no tool of a turn over reads with it.
    giveBack: (application) => {
      if (lent?.to !== application) return;
      if (user === application) bind(lent.from);
      lent = undefined;
    },
    forget: (application) => {
      if (lent?.from === application) lent = undefined;
      if (user === application) user = undefined;
    },
    returns: (application) => (tabOwners.returnOwner(application) ? bind(application) : undefined),
    keep: (application) => {
      if (lent?.to === application) lent = undefined;
    },
    // A form dropped tells its application once its end is noted, so a start that drops them tells
    // no one, lest a card read before that note offers Send it on a form gone.
    startEnded: (application, takes) => {
      if (takes) dropForms();
      if (starting !== application) return;
      starting = undefined;
      if (!takes) tell();
    },
  };
}

/** Which application has a tab, as the runs tell the rest of the app. */
export interface TabUsers {
  /** The application owning `tabId` (child tab or primary), or undefined when none did since start. */
  readonly tabUser: (tabId?: number) => number | undefined;
  /** The application whose Send it may send a form held on `tabId` now. */
  readonly sendsOn: (tabId: number) => number | undefined;
  /**
   * Gives `application`, moved back to work, the tabs it left with, as its form may still be there,
   * unless another application used them since.
   */
  readonly returnToWork: (application: number) => void;
}

export const tabUsers = ({ userOf, sendsOn, returns }: ReaderManager): TabUsers => ({
  tabUser: userOf,
  sendsOn,
  returnToWork: returns,
});
