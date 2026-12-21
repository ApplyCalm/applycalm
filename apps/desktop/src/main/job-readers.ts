// Per-application page reader lifecycle: keeps one active reader while preserving each
// application's named hosts across application switches (ARCHITECTURE §4.4, Next 42).
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

export interface ReaderManager {
  readonly currentApplication: () => number | undefined;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Gives the tab `application`'s turn opened back to the application that had it before. */
  readonly giveBack: (application: number) => void;
  /** Names `application` the tab's last user no more, nor gives the tab back to it, as it left work. */
  readonly forget: (application: number) => void;
  /** Keeps the tab lent to `application` its own after its turn, as a form on its line came from it. */
  readonly keep: (application: number) => void;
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
  const hostsByApp = new Map<number, Set<string>>();
  let reading: { readonly application: number; readonly reader: PageReader } | undefined;
  let user: number | undefined;
  let lent: { readonly from: number; readonly to: number } | undefined;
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
    bind(application);
  };
  return {
    currentApplication: () => user,
    readerFor: async (application: number) => {
      const page = tab();
      // Lent before the reader it had closes, so a Send it pressed meanwhile finds the tab lent.
      lend(application);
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
    keep: (application) => {
      if (lent?.to === application) lent = undefined;
    },
  };
}
