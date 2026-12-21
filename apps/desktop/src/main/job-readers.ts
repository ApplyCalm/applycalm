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
   * The application whose Send it may send a form held on `tabId`: while the first tab is lent to
   * another application's starting turn, only that one, as its agent drops every form held once it
   * has the task (Next 342).
   */
  readonly sendsOn: (tabId: number) => number | undefined;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Gives the tab `application`'s turn opened back to the application that had it before. */
  readonly giveBack: (application: number) => void;
  /** Names `application` the tab's last user no more, nor gives the tab back to it, as it left work. */
  readonly forget: (application: number) => void;
  /** Keeps the tab lent to `application` its own after its turn, as a form on its line came from it. */
  readonly keep: (application: number) => void;
  /** The turn of `application` took the tab its tools opened, so every form held drops. */
  readonly took: (application: number) => void;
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
  // Lent by the application that had the tab, or by none, to a turn whose harness starts.
  let lent: { readonly from: number | undefined; readonly to: number } | undefined;
  const bind = (application: number) => {
    tabOwners.bindPrimary(tab().id, application);
    const before = user;
    user = application;
    if (before === application) return;
    if (before !== undefined) changed(before);
    changed(application);
  };
  // Each application with a tab a page opened hears the first tab was lent or came back, as its
  // forms there wait while it is lent (Next 342).
  const loan = (next: typeof lent) => {
    const told = (lent === undefined) !== (next === undefined);
    lent = next;
    if (told) for (const owner of tabOwners.childOwners()) changed(owner);
  };
  // Lent by the application that has the tab now, so one that left work since it last used it
  // gets nothing back.
  const lend = (application: number) => {
    const from = tabOwners.ownerOf(tab().id);
    loan(from === application ? undefined : { from, to: application });
    bind(application);
  };
  const userOf = (tabId?: number) =>
    tabId !== undefined && tabOwners.isChild(tabId) ? tabOwners.ownerOf(tabId) : user;
  return {
    currentApplication: () => user,
    userOf,
    sendsOn: (tabId) => lent?.to ?? userOf(tabId),
    readerFor: async (application: number) => {
      const page = tab();
      // Lent before the reader it had closes, so a Send it pressed meanwhile finds the tab lent.
      lend(application);
      return open(page, application);
    },
    // The reader stays until the next turn asks for one, as no tool of a turn over reads with it.
    giveBack: (application) => {
      if (lent?.to !== application) return;
      const { from } = lent;
      loan(undefined);
      if (user === application && from !== undefined) bind(from);
    },
    // A turn still starting keeps the tab lent, though the tab goes back to no one after it.
    forget: (application) => {
      if (lent?.from === application) lent = { from: undefined, to: lent.to };
      if (user === application) user = undefined;
    },
    keep: (application) => {
      if (lent?.to === application) loan(undefined);
    },
    took: (application) => {
      if (lent?.to === application) loan(undefined);
      dropForms();
    },
  };
}
