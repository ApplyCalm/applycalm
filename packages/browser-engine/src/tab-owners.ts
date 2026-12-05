// Tracks which application owns each browser tab's WebContents id (ARCHITECTURE §4.5, Next 14 & 42).
// Child tabs inherit their opener's application and keep it even when the primary tab moves on to
// another application, so their held forms and downloads always land on the right application.

export interface TabOwners {
  /** Binds the primary tab `tabId` to `application` (replaces any prior primary owner). */
  readonly bindPrimary: (tabId: number, application: number) => void;
  /** Marks `childTabId` as a child of `openerTabId`, inheriting its owner if one is bound. */
  readonly inheritChild: (openerTabId: number, childTabId: number) => void;
  /** The application bound to `tabId`, or undefined when none is bound. */
  readonly ownerOf: (tabId: number) => number | undefined;
  /** Whether `tabId` is a child (popup) tab rather than the primary tab. */
  readonly isChild: (tabId: number) => boolean;
  /** Removes ownership state for a destroyed tab. */
  readonly forget: (tabId: number) => void;
}

/** Creates an isolated tab-ownership registry. */
export function createTabOwners(): TabOwners {
  const owners = new Map<number, number>();
  const children = new Set<number>();
  return {
    bindPrimary: (tabId, application) => {
      children.delete(tabId);
      owners.set(tabId, application);
    },
    inheritChild: (openerTabId, childTabId) => {
      children.add(childTabId);
      const openerOwner = owners.get(openerTabId);
      if (openerOwner !== undefined) owners.set(childTabId, openerOwner);
    },
    ownerOf: (tabId) => owners.get(tabId),
    isChild: (tabId) => children.has(tabId),
    forget: (tabId) => {
      owners.delete(tabId);
      children.delete(tabId);
    },
  };
}

/** Process-wide tab ownership registry shared between browser tabs and job runs. */
export const tabOwners: TabOwners = createTabOwners();
