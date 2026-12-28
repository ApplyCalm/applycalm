// Tracks which application owns each browser tab's WebContents id (ARCHITECTURE §4.5, Next 14 & 42).
// Child tabs inherit their opener's application and keep it even when the primary tab moves on to
// another application, so their held forms and downloads always land on the right application.

/**
 * The page a site card asks about, which the person opened to look at, or that of the form itself,
 * opened again once the one filled was gone.
 */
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
  /**
   * Notes that the person opened `tabId` themselves. It is their own from then on, with each tab a
   * page there opens: its application's, but none of the agent's.
   */
  readonly markOwn: (tabId: number) => void;
  readonly isOwn: (tabId: number) => boolean;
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
  /** Whether they did, on the page it has now. */
  readonly usedIn: (tabId: number) => boolean;
  /** Whether `tabId` shows the page of a site card of `application` that the person used. */
  readonly keepsAsked: (tabId: number, application: number) => boolean;
  /** Notes that the person sent `tabId` to another address, so nothing they did there is left. */
  readonly movesOn: (tabId: number) => void;
  /** Notes that a fill of the form at `form.address` took `tabId`. */
  readonly markFilled: (tabId: number, form: Asked) => void;
  /** Whether `tabId` is where the last fill of `form` worked, and nothing moved it on since. */
  readonly holdsForm: (tabId: number, form: Asked) => boolean;
  /** Notes that the page of `tabId` closed and the tab stays, so nothing done there is left. */
  readonly emptied: (tabId: number) => void;
  /** The application whose fill worked in `tabId` last, unless another one had the tab since. */
  readonly filledFor: (tabId: number) => number | undefined;
  /** The application bound to `tabId`, or undefined when none is bound. */
  readonly ownerOf: (tabId: number) => number | undefined;
  /** The one bound to `tabId` last, also once that one left work or its posting closed. */
  readonly lastOwnerOf: (tabId: number) => number | undefined;
  /** The same as `ownerOf`, or undefined while the person alone used the tab: what they open is not read there. */
  readonly turnOf: (tabId: number) => number | undefined;
  /**
   * Whether `tabId` is a tab of an application beside its first one, opened by a page there or by
   * the person. None that shows a page to look at is.
   */
  readonly isBeside: (tabId: number) => boolean;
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
   * Calls `hear` after each such leave that left tabs, and after each tab `opened` for an
   * application that had left, with its number as `leaveOf` gives it, until what it gives is run.
   */
  readonly onLeave: (hear: LeaveHeard) => () => void;
  /**
   * Which leave `tabId` was left in, by how many there were. One opened after its application left
   * has a leave of its own, from its opening. None once the application is back at work, or another
   * one has the tab.
   */
  readonly leaveOf: (tabId: number) => number | undefined;
  /**
   * Binds `application`, back at work, to the tabs it left with that no other application took
   * since, and gives whether the primary tab is among them.
   */
  readonly returnOwner: (application: number) => boolean;
}

type LeaveHeard = (leave: number, opened: boolean) => void;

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
      usedIn: (tabId: number) => used.has(tabId),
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

/** The form each tab was last filled for. */
function filledIn() {
  const filled = new Map<number, Asked>();
  const left = new Set<number>();
  return {
    calls: {
      markFilled: (tabId: number, form: Asked) => {
        filled.set(tabId, form);
        left.delete(tabId);
      },
      holdsForm: (tabId: number, form: Asked) => {
        const held = filled.get(tabId);
        const same = held?.application === form.application && held.address === form.address;
        return same && !left.has(tabId);
      },
      filledFor: (tabId: number) => filled.get(tabId)?.application,
    },
    /** `application` has the tab from now on, and only its own form stays there. */
    taken: (tabId: number, application: number) => {
      if (filled.get(tabId)?.application !== application) filled.delete(tabId);
    },
    /** The person sent the tab to another address, though its Back may bring the form again. */
    leaves: (tabId: number) => void left.add(tabId),
    forget: (tabId: number) => {
      filled.delete(tabId);
      left.delete(tabId);
    },
  };
}

/** The tabs the person opened by themselves, and those opened from them. */
function ownTabs() {
  const opened = new Set<number>();
  return {
    calls: {
      markOwn: (tabId: number) => void opened.add(tabId),
      isOwn: (tabId: number) => opened.has(tabId),
    },
    passesOn: (openerTabId: number, childTabId: number) => {
      if (opened.has(openerTabId)) opened.add(childTabId);
    },
    forget: (tabId: number) => void opened.delete(tabId),
  };
}

/** The application of each tab, and the one it had last. */
function ownersOf() {
  const owners = new Map<number, number>();
  const last = new Map<number, number>();
  const own = (tabId: number, application: number) => {
    owners.set(tabId, application);
    last.set(tabId, application);
  };
  return {
    owners,
    last,
    own,
    calls: {
      ownerOf: (tabId: number) => owners.get(tabId),
      lastOwnerOf: (tabId: number) => last.get(tabId),
      tabsOfOwner: (application: number) =>
        new Set([...owners].flatMap(([tabId, owner]) => (owner === application ? [tabId] : []))),
    },
    forget: (tabId: number) => {
      owners.delete(tabId);
      last.delete(tabId);
    },
    /** A tab opened after its application left work is of that one still. */
    passesOn: (openerTabId: number, childTabId: number) => {
      const [owner, before] = [owners.get(openerTabId), last.get(openerTabId)];
      if (before !== undefined) last.set(childTabId, before);
      if (owner !== undefined) own(childTabId, owner);
    },
  };
}

/** The tabs each application left with as it left work, until it is back or another one has them. */
function leaves({ owners, last }: Pick<ReturnType<typeof ownersOf>, "owners" | "last">) {
  const left = new Map<number, number>();
  const numbers = new Map<number, number>();
  const hearers = new Set<LeaveHeard>();
  let count = 0;
  const leave = (tabs: readonly number[], opened: boolean) => {
    count += 1;
    for (const tabId of tabs) numbers.set(tabId, count);
    for (const hear of hearers) hear(count, opened);
  };
  return {
    left,
    calls: {
      leaveOwner: (application: number) => {
        const tabs = handOver(application, owners, left);
        if (tabs.length > 0) leave(tabs, false);
      },
      onLeave: (hear: LeaveHeard) => {
        hearers.add(hear);
        return () => void hearers.delete(hear);
      },
      leaveOf: (tabId: number) => (owners.has(tabId) ? undefined : numbers.get(tabId)),
    },
    forget: (tabId: number) => {
      left.delete(tabId);
      numbers.delete(tabId);
    },
    /** Those of one gone for good come back no more. What is there still has its minute. */
    forgetOwner: (application: number) => {
      for (const [tabId, owner] of left) if (owner === application) left.delete(tabId);
    },
    /** A tab opened beside one whose application left comes back with that one. */
    passesOn: (openerTabId: number, childTabId: number) => {
      if (owners.has(openerTabId) || !last.has(openerTabId)) return;
      const owner = left.get(openerTabId);
      if (owner !== undefined) left.set(childTabId, owner);
      leave([childTabId], true);
    },
    /** A page to look at is bound to no application, so none brings it back. */
    looksAt: (tabId: number, application: number) => {
      if ([...left.values()].includes(application)) leave([tabId], true);
    },
  };
}

/** What a tab still has of the forms done there, and how each is over. */
function formsLeft(looked: ReturnType<typeof lookedAt>, filled: ReturnType<typeof filledIn>) {
  return {
    movesOn: (tabId: number) => {
      looked.worksOn(tabId);
      filled.leaves(tabId);
    },
    emptied: (tabId: number) => {
      looked.worksOn(tabId);
      filled.forget(tabId);
    },
  };
}

/** Creates an isolated tab-ownership registry. */
export function createTabOwners(): TabOwners {
  const owned = ownersOf();
  const { owners, last, own, passesOn } = owned;
  const children = new Set<number>();
  const looked = lookedAt(children);
  const filled = filledIn();
  const gone = leaves(owned);
  const { left, calls } = gone;
  const theirs = ownTabs();
  const { persons, ...binds } = bindings((tabId, application) => {
    children.delete(tabId);
    left.delete(tabId);
    looked.worksOn(tabId);
    filled.taken(tabId, application);
    own(tabId, application);
  });
  return {
    ...binds,
    ...owned.calls,
    ...looked.calls,
    ...filled.calls,
    ...theirs.calls,
    ...calls,
    ...formsLeft(looked, filled),
    bindSource: (tabId, application) => {
      looked.calls.bindSource(tabId, application);
      gone.looksAt(tabId, application);
    },
    inheritChild: (openerTabId, childTabId) => {
      children.add(childTabId);
      if (persons.has(openerTabId)) persons.add(childTabId);
      looked.passesOn(openerTabId, childTabId);
      theirs.passesOn(openerTabId, childTabId);
      passesOn(openerTabId, childTabId);
      gone.passesOn(openerTabId, childTabId);
    },
    turnOf: (tabId) => (persons.has(tabId) ? undefined : owners.get(tabId)),
    isBeside: (tabId) =>
      children.has(tabId) && last.has(tabId) && looked.calls.sourceOf(tabId) === undefined,
    isChild: (tabId) => children.has(tabId),
    childOwners: () =>
      new Set([...owners].flatMap(([tabId, owner]) => (children.has(tabId) ? [owner] : []))),
    forget: (tabId) => {
      owned.forget(tabId);
      looked.forget(tabId);
      filled.forget(tabId);
      children.delete(tabId);
      gone.forget(tabId);
      persons.delete(tabId);
      theirs.forget(tabId);
    },
    forgetOwner: (application) => {
      handOver(application, owners, left);
      looked.forgetOwner(application);
      gone.forgetOwner(application);
    },
    returnOwner: (application) =>
      handOver(application, left, owners).some((tabId) => !children.has(tabId)),
  };
}

/** Process-wide tab ownership registry shared between browser tabs and job runs. */
export const tabOwners: TabOwners = createTabOwners();
