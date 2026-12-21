// Tracks which application owns each browser tab's WebContents id (ARCHITECTURE §4.5, Next 14 & 42).
// Child tabs inherit their opener's application and keep it even when the primary tab moves on to
// another application, so their held forms and downloads always land on the right application.

export interface TabOwners {
  /** Binds the primary tab `tabId` to `application` (replaces any prior primary owner). */
  readonly bindPrimary: (tabId: number, application: number) => void;
  /** Marks `childTabId` as a child of `openerTabId`, inheriting its owner if one is bound. */
  readonly inheritChild: (openerTabId: number, childTabId: number) => void;
  /** Search results leave with the application, but have no job for forms or downloads. */
  readonly bindSource: (tabId: number, application: number) => void;
  readonly sourceOf: (tabId: number) => number | undefined;
  /** The application bound to `tabId`, or undefined when none is bound. */
  readonly ownerOf: (tabId: number) => number | undefined;
  /** Whether `tabId` is a child (popup) tab rather than the primary tab. */
  readonly isChild: (tabId: number) => boolean;
  /** The applications bound to a child tab. */
  readonly childOwners: () => ReadonlySet<number>;
  /** All tab ids currently bound to `application`. */
  readonly tabsOfOwner: (application: number) => ReadonlySet<number>;
  /** Removes ownership state for a destroyed tab. */
  readonly forget: (tabId: number) => void;
  /** Removes all tab ownership bindings for an application that left work or closed. */
  readonly forgetOwner: (application: number) => void;
}

/** Creates an isolated tab-ownership registry. */
export function createTabOwners(): TabOwners {
  const owners = new Map<number, number>();
  const sources = new Map<number, number>();
  const children = new Set<number>();
  return {
    bindPrimary: (tabId, application) => {
      children.delete(tabId);
      owners.set(tabId, application);
    },
    bindSource: (tabId, application) => {
      children.add(tabId);
      sources.set(tabId, application);
    },
    sourceOf: (tabId) => sources.get(tabId),
    inheritChild: (openerTabId, childTabId) => {
      children.add(childTabId);
      const source = sources.get(openerTabId);
      if (source !== undefined) sources.set(childTabId, source);
      const openerOwner = owners.get(openerTabId);
      if (openerOwner !== undefined) owners.set(childTabId, openerOwner);
    },
    ownerOf: (tabId) => owners.get(tabId),
    isChild: (tabId) => children.has(tabId),
    childOwners: () => {
      const found = new Set<number>();
      for (const tabId of children) {
        const owner = owners.get(tabId);
        if (owner !== undefined) found.add(owner);
      }
      return found;
    },
    tabsOfOwner: (application) => {
      const matched = new Set<number>();
      for (const [tabId, owner] of owners) if (owner === application) matched.add(tabId);
      return matched;
    },
    forget: (tabId) => {
      owners.delete(tabId);
      sources.delete(tabId);
      children.delete(tabId);
    },
    forgetOwner: (application) => {
      for (const [tabId, owner] of owners) {
        if (owner === application) owners.delete(tabId);
      }
    },
  };
}

/** Process-wide tab ownership registry shared between browser tabs and job runs. */
export const tabOwners: TabOwners = createTabOwners();
