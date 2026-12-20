// Per-application page reader lifecycle: keeps one active reader while preserving each
// application's named hosts across application switches (ARCHITECTURE §4.4, Next 42).
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

export interface ReaderManager {
  readonly currentApplication: () => number | undefined;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Gives the tab `from`'s turn opened back to `to`, the application that had it before. */
  readonly giveBack: (from: number, to: number | undefined) => void;
}

/** Keeps one reader at a time while preserving named hosts per application across switches. */
export function readerManager(tab: () => WebContents): ReaderManager {
  const hostsByApp = new Map<number, Set<string>>();
  let reading: { readonly application: number; readonly reader: PageReader } | undefined;
  let user: number | undefined;
  const bind = (application: number) => {
    tabOwners.bindPrimary(tab().id, application);
    user = application;
  };
  return {
    currentApplication: () => user,
    readerFor: async (application: number) => {
      const page = tab();
      if (reading?.application === application) {
        bind(application);
        return reading.reader;
      }
      // A form held for another application stays on its line until this turn's harness hands the
      // agent the task, which drops it, so a harness that fails before then leaves it (§4.4).
      if (reading !== undefined) {
        hostsByApp.set(reading.application, new Set(reading.reader.namedHosts()));
        await reading.reader.close();
      }
      bind(application);
      reading = {
        application,
        reader: pageReaderFor(page, READ_LIMIT_MS, hostsByApp.get(application) ?? [], application),
      };
      return reading.reader;
    },
    // The reader stays until the next turn asks for one, as no tool of a turn over reads with it.
    giveBack: (from, to) => {
      if (user === from && to !== undefined && to !== from) bind(to);
    },
  };
}
