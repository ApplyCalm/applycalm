// Tracks which application owns each browser tab's WebContents id (ARCHITECTURE §4.5, Next 14 & 42).
// Child tabs inherit their opener's application and keep it even when the primary tab moves on to
// another application, so their held forms and downloads always land on the right application.

/** The page a site card asks about, which the person opened to look at. */
export interface Asked {
  readonly application: number;
  readonly address: string;
}

export interface TabOwners {
  /** Binds the primary tab `tabId` to `application` (replaces any prior primary owner). */
  readonly bindPrimary: (tabId: number, application: number) => void;
  /** Binds `tabId`, where the person opens a page and no turn of `application` worked yet. */
  readonly bindPersons: (tabId: number, application: number) => void;
  /** Calls `hear` after each binding of the primary tab, until what it gives back is run. */
  readonly onBind: (hear: () => void) => () => void;
  /** Marks `childTabId` as a child of `openerTabId`, inheriting its owner if one is bound. */
  readonly inheritChild: (openerTabId: number, childTabId: number) => void;
  /** Search results leave with the application, but have no job for forms or downloads. */
  readonly bindSource: (tabId: number, application: number) => void;
  readonly sourceOf: (tabId: number) => number | undefined;
  /**
   * Notes that `tabId` shows the page of a site card, whose form can be the application's own. It
   * holds until a turn or the person's own work takes the tab.
   */
  readonly markAsked: (tabId: number, asked: Asked) => void;
  readonly askedOn: (tabId: number) => Asked | undefined;
  /** Notes that the person pressed in the page of `tabId`, so they may have typed there. */
  readonly personUsed: (tabId: number) => void;
  /** Whether `tabId` shows the page of a site card of `application` that the person used. */
  readonly keepsAsked: (tabId: number, application: number) => boolean;
  /** The application bound to `tabId`, or undefined when none is bound. */
  readonly ownerOf: (tabId: number) => number | undefined;
  /** The one bound to `tabId` last, also once that one left work or its posting closed. */
  readonly lastOwnerOf: (tabId: number) => number | undefined;
  /** The same as `ownerOf`, or undefined while the person alone used the tab: what they open is not read there. */
  readonly turnOf: (tabId: number) => number | undefined;
  /** Whether `tabId` is a child (popup) tab rather than the primary tab. */
  readonly isChild: (tabId: number) => boolean;
  /** The applications bound to a child tab. */
  readonly childOwners: () => ReadonlySet<number>;
  /** All tab ids currently bound to `application`. */
  readonly tabsOfOwner: (application: number) => ReadonlySet<number>;
  /** Removes ownership state for a destroyed tab. */
  readonly forget: (tabId: number) => void;
  /** Removes all tab ownership bindings of an application whose posting closed, for good. */
  readonly forgetOwner: (application: number) => void;
  /** Removes those of an application that left work, until `returnOwner` brings them back. */
  readonly leaveOwner: (application: number) => void;
  /**
   * Binds `application`, back at work, to the tabs it left with that no other application took
   * since, and gives whether the primary tab is among them.
   */
  readonly returnOwner: (application: number) => boolean;
}

/** Moves each tab of `application` from one list to the other, and gives those moved. */
function handOver(application: number, from: Map<number, number>, to: Map<number, number>) {
  const tabs = [...from].flatMap(([tabId, owner]) => (owner === application ? [tabId] : []));
  for (const tabId of tabs) {
    from.delete(tabId);
    to.set(tabId, application);
  }
  return tabs;
}

/** How a tab gets its application, by a turn or by the person, which `bound` notes. */
function bindings(bound: (tabId: number, application: number) => void) {
  const persons = new Set<number>();
  const hearers = new Set<() => void>();
  const bind = (tabId: number, application: number) => {
    bound(tabId, application);
    for (const hear of hearers) hear();
  };
  return {
    /** The tabs the person alone used. */
    persons,
    bindPrimary: (tabId: number, application: number) => {
      persons.delete(tabId);
      bind(tabId, application);
    },
    bindPersons: (tabId: number, application: number) => {
      persons.add(tabId);
      bind(tabId, application);
    },
    onBind: (hear: () => void) => {
      hearers.add(hear);
      return () => void hearers.delete(hear);
    },
  };
}

/** The tabs that hold a page to look at, each with the application it was opened for. */
function lookedAt(children: Set<number>) {
  const sources = new Map<number, number>();
  const asked = new Map<number, Asked>();
  const used = new Set<number>();
  return {
    calls: {
      bindSource: (tabId: number, application: number) => {
        children.add(tabId);
        sources.set(tabId, application);
      },
      sourceOf: (tabId: number) => sources.get(tabId),
      markAsked: (tabId: number, page: Asked) => void asked.set(tabId, page),
      askedOn: (tabId: number) => asked.get(tabId),
      personUsed: (tabId: number) => void used.add(tabId),
      keepsAsked: (tabId: number, application: number) =>
        used.has(tabId) && asked.get(tabId)?.application === application,
    },
    /** Work on `tabId` moves its page on. */
    worksOn: (tabId: number) => {
      asked.delete(tabId);
      used.delete(tabId);
    },
    forgetOwner: (application: number) => {
      for (const [tabId, page] of asked) if (page.application === application) asked.delete(tabId);
    },
    /** A page that `openerTabId` opened is of the same kind. */
    passesOn: (openerTabId: number, childTabId: number) => {
      const source = sources.get(openerTabId);
      if (source !== undefined) sources.set(childTabId, source);
      const page = asked.get(openerTabId);
      if (page !== undefined) asked.set(childTabId, page);
    },
    forget: (tabId: number) => {
      sources.delete(tabId);
      asked.delete(tabId);
      used.delete(tabId);
    },
  };
}

/** Creates an isolated tab-ownership registry. */
export function createTabOwners(): TabOwners {
  const owners = new Map<number, number>();
  const children = new Set<number>();
  const looked = lookedAt(children);
  // The tabs of each application that left work, until another has them.
  const left = new Map<number, number>();
  const last = new Map<number, number>();
  const own = (tabId: number, application: number) => {
    owners.set(tabId, application);
    last.set(tabId, application);
  };
  const { persons, ...binds } = bindings((tabId, application) => {
    children.delete(tabId);
    left.delete(tabId);
    looked.worksOn(tabId);
    own(tabId, application);
  });
  return {
    ...binds,
    ...looked.calls,
    inheritChild: (openerTabId, childTabId) => {
      children.add(childTabId);
      if (persons.has(openerTabId)) persons.add(childTabId);
      looked.passesOn(openerTabId, childTabId);
      const openerOwner = owners.get(openerTabId);
      if (openerOwner !== undefined) own(childTabId, openerOwner);
    },
    ownerOf: (tabId) => owners.get(tabId),
    lastOwnerOf: (tabId) => last.get(tabId),
    turnOf: (tabId) => (persons.has(tabId) ? undefined : owners.get(tabId)),
    isChild: (tabId) => children.has(tabId),
    childOwners: () =>
      new Set([...owners].flatMap(([tabId, owner]) => (children.has(tabId) ? [owner] : []))),
    tabsOfOwner: (application) =>
      new Set([...owners].flatMap(([tabId, owner]) => (owner === application ? [tabId] : []))),
    forget: (tabId) => {
      owners.delete(tabId);
      last.delete(tabId);
      looked.forget(tabId);
      children.delete(tabId);
      left.delete(tabId);
      persons.delete(tabId);
    },
    forgetOwner: (application) => {
      handOver(application, owners, left);
      looked.forgetOwner(application);
      for (const [tabId, owner] of left) if (owner === application) left.delete(tabId);
    },
    leaveOwner: (application) => void handOver(application, owners, left),
    returnOwner: (application) =>
      handOver(application, left, owners).some((tabId) => !children.has(tabId)),
  };
}

/** Process-wide tab ownership registry shared between browser tabs and job runs. */
export const tabOwners: TabOwners = createTabOwners();
