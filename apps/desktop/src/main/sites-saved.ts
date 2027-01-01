// The save of the sites' cookies and page storage, such as a sign-in, as the last step of a quit
// before the app leaves. What a site keeps in an IndexedDB has no such save: Electron ends that one
// at its `quit`, and nothing tells that it is on the disk.
import { setTimeout } from "node:timers/promises";
import { turnFailure } from "./turn-ends.ts";

/**
 * How long a quit waits for the save. One that takes longer goes on behind Electron's `quit`, which
 * saves both again, and its failure is told to nobody.
 */
export const SAVE_MS = 5_000;

// No site has this address, so nothing is cleared there.
const NO_SITE = "https://nothing.invalid";

/** What the save asks of a session of Electron's. */
export interface KeptSession {
  readonly isPersistent: () => boolean;
  readonly flushStorageData: () => void;
  readonly clearStorageData: (of: { origin: string; storages: "localstorage"[] }) => Promise<void>;
  readonly cookies: { readonly flushStore: () => Promise<void> };
}

/** Saves the cookies and the page storage of `own`, and ends once both are on the disk. */
async function save(own: KeptSession): Promise<void> {
  own.flushStorageData();
  // That tells no end. A clear of page storage waits behind it in one line, and tells its own.
  const stored = own.clearStorageData({ origin: NO_SITE, storages: ["localstorage"] });
  await Promise.all([own.cookies.flushStore(), stored]);
}

export function savedSites(saveMs = SAVE_MS) {
  const sessions = new Set<KeptSession>();
  const saveAll = async () => {
    // Each has its own end, so one that fails takes no other's time.
    const ends = await Promise.allSettled([...sessions].map(save));
    const failures = ends.flatMap((end) => (end.status === "rejected" ? [end.reason] : []));
    if (failures.length > 0) throw turnFailure(failures, "Not every session was saved");
    return ends.length > 0;
  };
  return {
    /** Counts a session the app opened among those to save, unless it is in memory alone. */
    opened: (made: KeptSession): void => {
      if (made.isPersistent()) sessions.add(made);
    },
    /** Leaves out the session of a profile the person removed. A save would make its files again. */
    removed: (own: KeptSession): void => void sessions.delete(own),
    /** Saves every session, and answers whether there was one and all of it is on the disk. */
    save: (): Promise<boolean> =>
      Promise.race([saveAll(), setTimeout(saveMs, false, { ref: false })]),
  };
}

/** The sites of this run of the app. */
export const appSites = savedSites();
