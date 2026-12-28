// The browser each application's page stays in. A page that waits for the person, as a filled form
// does, stays as it is while the next application's turn works in another one (ARCHITECTURE §4.1).
import { startedIn } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

/** The pages kept besides the one the agent works in. Each costs memory. */
export const MOST_KEPT = 5;

/** What the runs ask of the browser's tabs. */
export interface KeptPages {
  /** Gives the agent the tabs a turn of `application` works in: its own, or some no page needs. */
  readonly take: (application: number) => void;
  /** Whether `take` finds such tabs without one more than the app keeps. */
  readonly room: (application: number) => boolean;
  /** How many tabs hold a page that waits for the person, besides that of the one `running`. */
  readonly waiting: (running: number | undefined) => number;
  /** The applications whose page those tabs hold, by their ids. */
  readonly holders: (running: number | undefined) => readonly number[];
  /**
   * The page the person gives back with Hand back of `application`: the first one of the tabs the
   * pane shows with it open, which its turn then works in. None while the pane shows no tab.
   */
  readonly given: (application: number) => WebContents | undefined;
  /** The tabs beside each other that the agent works in now. None before the first is made. */
  readonly agentTabs: () => readonly number[];
  /** Whether the pane shows the agent's tabs, and not those of an application that waits. */
  readonly showsAgents: () => boolean;
}

type Beside = Pick<KeptPages, "agentTabs">;

/** Whether `tabId` is one of the tabs of an application that waits, beside no page of the agent's. */
export const waitsApart = (kept: Beside | undefined, tabId: number): boolean =>
  kept !== undefined && !kept.agentTabs().includes(tabId);

/** What tells the kept tabs' forms from those on the agent's. */
export interface KeptForms {
  readonly kept?: Beside;
  readonly heldForms: (application: number, tabId?: number) => ReadonlySet<string>;
}

/** The forms of `applications` held on the agent's tabs, or undefined for all where there is one tab. */
export const formsBeside = (
  { kept, heldForms }: Partial<KeptForms>,
  applications: Iterable<number>,
): ReadonlySet<string> | undefined => {
  if (kept === undefined || heldForms === undefined) return undefined;
  const tabs = kept.agentTabs();
  return new Set(
    [...applications].flatMap((id) => tabs.flatMap((tabId) => [...heldForms(id, tabId)])),
  );
};

interface Page {
  readonly id: number;
  readonly isDestroyed: () => boolean;
}

interface Tabs {
  readonly page: Page;
  /** The browser profile its pages have the sign-ins of. */
  readonly profile: string;
}

/** What makes and closes sets of tabs, and the browser profile each is for. */
export interface TabSets<T extends Tabs> {
  readonly open: (profile: string) => T;
  readonly close: (tabs: T) => void;
  /** The profile the pages of `application` open in, or, with none, those of a new one. */
  readonly profileOf: (application: number | undefined) => string;
  /** Whether `tabs` hold their first page alone, with no other page beside it. */
  readonly alone: (tabs: T) => boolean;
  /** Whether the person has a page they opened there, as from the site card or with the plus. */
  readonly looked: (tabs: T) => boolean;
  /** Whether Undo can still bring back the application that left `tabs`, with what was typed there. */
  readonly undoing: (tabs: T) => boolean;
  /** Hears that `application` has `tabs` from now on, whose pages of another one close. */
  readonly given: (tabs: T, application: number | undefined) => void;
}

export interface KeptTabs<T extends Tabs> extends Omit<KeptPages, "showsAgents" | "given"> {
  /** The page Hand back of `application` gives, where the pane `shows` those tabs with it open. */
  readonly given: (application: number, shows?: T) => T["page"] | undefined;
  /** The agent's tabs, made when first asked for. */
  readonly agents: () => T;
  /** The agent's tabs, once there are some. */
  readonly made: () => T | undefined;
  /** The tabs whose first page is `application`'s. */
  readonly of: (application: number | undefined) => T | undefined;
  /**
   * The tabs the pane shows with `application` open, or with none: its own, and no page of another
   * one's. Those it `shows` stay while no other has them, as once it left work.
   */
  readonly onShow: (application: number | undefined, shows?: T) => T | undefined;
  /**
   * The tabs for a page the person opens there, which the agent and no other application have: those
   * the pane `shows`, or its own.
   */
  readonly persons: (application: number | undefined, shows?: T) => T;
  readonly all: () => readonly T[];
  /** Closes every tab in the browser profile `profile`, which the person removed. */
  readonly leave: (profile: string) => void;
}

type Whose<T extends Tabs> = (page: T["page"]) => number | undefined;

const ownerOf = ({ page }: Tabs) => tabOwners.ownerOf(page.id);

/** Finds in `tabs` those of an application. `whose` gives the application whose page one shows. */
function tabsOf<T extends Tabs>(
  tabs: readonly T[],
  whose: Whose<T>,
  profileOf: TabSets<T>["profileOf"],
) {
  const fits = (one: T, application: number | undefined) => one.profile === profileOf(application);
  const of = (application: number | undefined) =>
    application === undefined
      ? undefined
      : tabs.find((one) => ownerOf(one) === application && fits(one, application));
  // Those an application left can hold what was typed for it, so only that one shows them again.
  const leftBy = ({ page }: T) => tabOwners.lastOwnerOf(page.id);
  /** The tabs of no application, which show `application`'s page still, or a page of nobody's. */
  const nobodys = (application: number | undefined) =>
    tabs.find(
      (one) =>
        ownerOf(one) === undefined &&
        whose(one.page) === application &&
        [undefined, application].includes(leftBy(one)) &&
        fits(one, application),
    );
  const onShow: KeptTabs<T>["onShow"] = (application, shows) => {
    const own = of(application);
    if (own === undefined)
      return shows !== undefined && ownerOf(shows) === undefined && fits(shows, application)
        ? shows
        : nobodys(application);
    const user = whose(own.page);
    return user === undefined || user === application ? own : undefined;
  };
  return { fits, of, onShow };
}

type Holds = (application: number) => boolean;
type Opened<T extends Tabs> = (page: T["page"]) => readonly Page[];

/** The pages of `tabs` that are still there. */
const idsIn = <T extends Tabs>(tabs: T | undefined, opened: Opened<T>) =>
  (tabs === undefined ? [] : [tabs.page, ...opened(tabs.page)]).flatMap((page) =>
    page.isDestroyed() ? [] : [page.id],
  );

/**
 * The sets there are, and which of them the agent works in. A set stays in the profile it was made
 * in, so at the most the app keeps, one no page needs makes way for one in another profile. One
 * with pages opened from it never does, as the person may have typed in them.
 */
function shelf<T extends Tabs>(sets: TabSets<T>, holds: Holds, opened: Opened<T>) {
  const tabs: T[] = [];
  const now: { agents: T | undefined } = { agents: undefined };
  const isFree = (page: Page) => {
    const owner = tabOwners.ownerOf(page.id);
    if (owner !== undefined) return !holds(owner);
    // A form begun where no application is yet waits for the person. One that an application left
    // behind, as it was archived, waits for nobody.
    return !startedIn(page.id) || tabOwners.lastOwnerOf(page.id) !== undefined;
  };
  const free = (one: T) => isFree(one.page) && !sets.looked(one);
  /** Whether no page there waits for the person, nor one opened from it. */
  const spent = (one: T) => free(one) && opened(one.page).every(isFree);
  // What Undo can bring back goes only where nothing else can.
  const spares = (from: readonly T[]) => from.find((one) => !sets.undoing(one)) ?? from[0];
  const drop = (one: T) => {
    tabs.splice(tabs.indexOf(one), 1);
    if (now.agents === one) now.agents = undefined;
    sets.close(one);
  };
  return {
    tabs,
    now,
    free,
    spent,
    spares,
    /** Makes a set for `application`, in the place of one that is `spent` once there are enough. */
    add: (application: number | undefined, mayDrop: (one: T) => boolean = () => true) => {
      const goes = (one: T) => mayDrop(one) && spent(one) && sets.alone(one);
      const spare = tabs.length > MOST_KEPT ? tabs.filter(goes) : [];
      const old = spares([...spare.filter((one) => one !== now.agents), ...spare]);
      if (old !== undefined) drop(old);
      const made = sets.open(sets.profileOf(application));
      tabs.push(made);
      return made;
    },
    leave: (profile: string) => {
      for (const one of tabs.filter((each) => each.profile === profile)) drop(one);
    },
  };
}

/** Chooses the tabs of an application's turn: its own, or free ones, until it needs new ones. */
function choice<T extends Tabs>(
  sets: TabSets<T>,
  { tabs, now, free, spares }: ReturnType<typeof shelf<T>>,
  { fits, of }: ReturnType<typeof tabsOf<T>>,
) {
  const fitting = (from: readonly T[], application: number) =>
    spares(from.filter((one) => free(one) && fits(one, application)));
  const next = (application: number) => {
    const own = of(application);
    if (own !== undefined) return own;
    const one = fitting(now.agents === undefined ? tabs : [now.agents, ...tabs], application);
    // There is room for one more set, so what Undo can bring back stays.
    return one !== undefined && sets.undoing(one) && tabs.length <= MOST_KEPT ? undefined : one;
  };
  return { fitting, next };
}

/**
 * Tabs made by `sets`. `holds` tells whether the page of an application waits for the person, so no
 * other application may use its tabs, `opened` gives the pages opened from the first one, and
 * `whose` the application whose page the first one shows, which can be the one before's.
 */
export function keptTabs<T extends Tabs>(
  sets: TabSets<T>,
  holds: Holds,
  opened: Opened<T>,
  whose: Whose<T>,
): KeptTabs<T> {
  const shelved = shelf(sets, holds, opened);
  const { tabs, now, free, spent, add, leave } = shelved;
  const found = tabsOf(tabs, whose, sets.profileOf);
  const { of, onShow } = found;
  const { fitting, next } = choice(sets, shelved, found);
  const heldBeside = (running: number | undefined) =>
    tabs.filter((one) => !free(one) && ownerOf(one) !== running);
  const persons = (application: number | undefined, shows?: T) => {
    const own = of(application);
    if (own !== undefined) return own;
    const left = onShow(application, shows);
    if (left !== undefined) {
      sets.given(left, application);
      return left;
    }
    const { agents } = now;
    const others = (one: T) => one !== agents;
    // Tabs of another application would show nothing where there is none yet to bind them to.
    const spare =
      tabs.length <= MOST_KEPT || application === undefined
        ? undefined
        : fitting(tabs.filter(others), application);
    const made = spare ?? add(application, others);
    if (application !== undefined) tabOwners.bindPersons(made.page.id, application);
    sets.given(made, application);
    return made;
  };
  return {
    onShow,
    persons,
    leave,
    given: (application, shows) => {
      const page = onShow(application, shows)?.page;
      if (page === undefined || page.isDestroyed()) return undefined;
      // A tab of nobody's becomes its own, or its turn could take another that is free.
      if (tabOwners.ownerOf(page.id) === undefined) tabOwners.bindPersons(page.id, application);
      return page;
    },
    agents: () => (now.agents ??= add(undefined)),
    made: () => now.agents,
    of,
    all: () => tabs,
    agentTabs: () => idsIn(now.agents, opened),
    room: (application) =>
      tabs.length <= MOST_KEPT || next(application) !== undefined || tabs.some(spent),
    waiting: (running) => heldBeside(running).length,
    holders: (running) => [...new Set(heldBeside(running).flatMap((one) => ownerOf(one) ?? []))],
    // One more than the app keeps is better than a form lost, for the person's page as here.
    take: (application) => {
      const taken = next(application) ?? add(application);
      now.agents = taken;
      // Tabs that were its own pass to no one, so no page there closes.
      if (ownerOf(taken) === application) return;
      // Its own at once, so nothing the person does on a page of nobody's reaches the turn.
      if (ownerOf(taken) === undefined) tabOwners.bindPrimary(taken.page.id, application);
      sets.given(taken, application);
    },
  };
}
