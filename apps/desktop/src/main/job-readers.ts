// Per-application page reader lifecycle: keeps one active reader while preserving each
// application's named hosts across application switches (ARCHITECTURE §4.4, Next 42).
import { dropForms } from "@applycalm/browser-engine/held";
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

export interface ReaderManager {
  readonly currentApplication: () => number | undefined;
  readonly readerFor: (application: number) => Promise<PageReader>;
}

/** Keeps one reader at a time while preserving named hosts per application across switches. */
export function readerManager(tab: () => WebContents): ReaderManager {
  const hostsByApp = new Map<number, Set<string>>();
  let reading: { readonly application: number; readonly reader: PageReader } | undefined;
  return {
    currentApplication: () => reading?.application,
    readerFor: async (application: number) => {
      const page = tab();
      if (reading?.application === application) {
        tabOwners.bindPrimary(page.id, application);
        return reading.reader;
      }
      // A form the tab holds for another application drops unsent, as its feed loses the tab (§4.4).
      dropForms(new Set([page.id]));
      if (reading !== undefined) {
        hostsByApp.set(reading.application, new Set(reading.reader.namedHosts()));
        await reading.reader.close();
      }
      tabOwners.bindPrimary(page.id, application);
      reading = {
        application,
        reader: pageReaderFor(page, READ_LIMIT_MS, hostsByApp.get(application) ?? [], application),
      };
      return reading.reader;
    },
  };
}
