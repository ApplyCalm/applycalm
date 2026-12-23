// Per-application page reader lifecycle: keeps one active reader while preserving each
// application's named hosts across application switches (ARCHITECTURE §4.4, Next 42).
import { dropForms } from "@applycalm/browser-engine/held";
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import { formsBeside, type KeptForms, waitsApart } from "./kept-tabs.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { PersonReads } from "./page-point.ts";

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
  /** The tab's reader for the person of `application`, which takes no tab, or none while it has none. */
  readonly personReads: PersonReads;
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
   * ended first. With `takes`, its agent takes the tab its tools opened, so every form held on its
   * tabs drops.
   */
  readonly startEnded: (application: number, takes: boolean) => void;
}

// One reader at a time, each application's named hosts kept across switches.
function oneReader() {
  const hostsByApp = new Map<number, Set<string>>();
  let reading:
    | { readonly application: number; readonly page: WebContents; readonly reader: PageReader }
    | undefined;
  // A turn that starts as the person's reader opens waits, or it would get the one closing.
  const { inTurn } = oneAtATime();
  const open = async (page: WebContents, application: number) => {
    if (reading?.application === application && reading.page === page) return reading.reader;
    // A form held for another application stays on its line until this turn's harness hands the
    // agent the task, which drops it, so a harness that fails before then leaves it (§4.4).
    if (reading !== undefined) {
      hostsByApp.set(reading.application, new Set(reading.reader.namedHosts()));
      await reading.reader.close();
    }
    reading = {
      application,
      page,
      reader: pageReaderFor(page, READ_LIMIT_MS, hostsByApp.get(application) ?? [], application),
    };
    return reading.reader;
  };
  return (page: WebContents, application: number) => inTurn(() => open(page, application));
}

/** Reads the tab for the person of an application that has it. */
function forPerson(tab: () => WebContents, open: ReturnType<typeof oneReader>): PersonReads {
  return async (application) => {
    const page = tab();
    return tabOwners.ownerOf(page.id) === application ? open(page, application) : undefined;
  };
}

// Each application with a tab a page opened hears a turn's start began or ended, as its forms there
// wait meanwhile (Next 342).
function tellChildOwners(changed: (application: number) => void) {
  for (const owner of tabOwners.childOwners()) changed(owner);
}

/** The application that last used the first tab, which `changed` hears of as the tab passes on. */
function tabUser(tab: () => WebContents, changed: (application: number) => void) {
  let user: number | undefined;
  /** Every application that had the tab. */
  const all = new Set<number>();
  return {
    all,
    now: () => user,
    bind: (application: number, tabId = tab().id) => {
      tabOwners.bindPrimary(tabId, application);
      const before = user;
      user = application;
      all.add(application);
      if (before === application) return;
      if (before !== undefined) changed(before);
      changed(application);
    },
    forget: (application: number) => {
      if (user === application) user = undefined;
    },
  };
}

/**
 * The application of each tab. A turn takes the tab its application had before its tools open it, so
 * where each application has a tab, the last `user` of the agent's is late.
 */
const usersOf = (kept: KeptForms["kept"], user: () => number | undefined) => (tabId?: number) => {
  if (tabId === undefined) return user();
  const owner = tabOwners.ownerOf(tabId);
  if (tabOwners.isChild(tabId) || waitsApart(kept, tabId)) return owner;
  return kept === undefined ? user() : (owner ?? user());
};

/**
 * Keeps one reader at a time while preserving named hosts per application across switches, and
 * tells `changed` of each application the tab passes from or to, as its held forms' Send it waits
 * while another application's turn has the tab (Next 340). The tabs `beside` keeps apart from the
 * agent's stay with their application, whoever works on the agent's.
 */
export function readerManager(
  tab: () => WebContents,
  changed: (application: number) => void,
  beside: Partial<KeptForms> = {},
): ReaderManager {
  const { kept } = beside;
  const open = oneReader();
  const user = tabUser(tab, changed);
  const { bind } = user;
  let lent: { readonly tab: number; readonly from: number; readonly to: number } | undefined;
  // The application whose turn starts on the tab, until its harness hands its agent the task.
  let starting: number | undefined;
  // Lent by the application that has the tab, not one that left work since it last used it.
  const lend = (application: number) => {
    const { id } = tab();
    const from = tabOwners.ownerOf(id);
    const lends = from !== undefined && from !== application;
    lent = lends ? { tab: id, from, to: application } : undefined;
    // Told once the start is noted, so an application that reads its forms then finds them waiting.
    const begins = starting === undefined;
    starting = application;
    bind(application);
    if (begins) tellChildOwners(changed);
  };
  const userOf = usersOf(kept, user.now);
  return {
    currentApplication: user.now,
    userOf,
    // A turn drops no form of the tabs apart from its own, so their Send it waits for none.
    sendsOn: (tabId) => (waitsApart(kept, tabId) ? userOf(tabId) : (starting ?? userOf(tabId))),
    readerFor: async (application: number) => {
      const page = tab();
      // Lent before the reader it had closes, so a Send it pressed meanwhile finds the tab lent.
      lend(application);
      return open(page, application);
    },
    personReads: forPerson(tab, open),
    // The reader stays until the next turn asks for one, as no tool of a turn over reads with it.
    giveBack: (application) => {
      if (lent?.to !== application) return;
      if (user.now() === application) bind(lent.from, lent.tab);
      lent = undefined;
    },
    forget: (application) => {
      if (lent?.from === application) lent = undefined;
      user.forget(application);
    },
    returns: (application) => {
      if (!tabOwners.returnOwner(application)) return;
      if (kept && tabOwners.ownerOf(tab().id) !== application) return changed(application);
      bind(application);
    },
    keep: (application) => {
      if (lent?.to === application) lent = undefined;
    },
    // A form dropped tells its application once its end is noted, so a start that drops them tells
    // no one, lest a card read before that note offers Send it on a form gone.
    startEnded: (application, takes) => {
      if (takes) dropForms(formsBeside(beside, user.all));
      if (starting !== application) return;
      starting = undefined;
      if (!takes) tellChildOwners(changed);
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
  readonly personReads: PersonReads;
}

export const tabUsers = (readers: ReaderManager): TabUsers => ({
  tabUser: readers.userOf,
  sendsOn: readers.sendsOn,
  returnToWork: readers.returns,
  personReads: readers.personReads,
});
