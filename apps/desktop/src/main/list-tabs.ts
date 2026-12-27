// The browser tabs a list of jobs stands in (ARCHITECTURE §6.6), so no application's turn takes one.

const hostOf = (address: string) => (URL.canParse(address) ? new URL(address).host : "");

/** Notes which tabs hold a list, each by the sites of its lists. */
export function listTabs() {
  const sites = new WeakMap<object, Set<string>>();
  const opening = new WeakSet<object>();
  return {
    /** Counts `tab` among them for the list at `address`, which `opens` there if it is not yet. */
    holds: async (tab: object, address: string, opens?: () => Promise<unknown>): Promise<void> => {
      sites.set(tab, new Set([...(sites.get(tab) ?? []), hostOf(address)]));
      if (opens === undefined) return;
      opening.add(tab);
      try {
        await opens();
      } finally {
        opening.delete(tab);
      }
    },
    /** Whether `tab`, whose pages are at `addresses`, still shows a list or a page of its site. */
    shows: (tab: object, addresses: readonly string[]): boolean => {
      const of = sites.get(tab);
      if (of === undefined) return false;
      return opening.has(tab) || addresses.some((address) => of.has(hostOf(address)));
    },
  };
}
