// The browser each application's page stays in. A page that waits for the person, as a filled form
// does, stays as it is while the next application's turn works in another one (ARCHITECTURE §4.1).
import { startedIn } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

/** What the runs ask of the browser's tabs. */
export interface KeptPages {
  /**
   * Whether a turn of `application` finds tabs without one more than the app keeps: its own, or
   * some no page waits for the person in. Those of the other turns at work count for nothing, and
   * each application `starting` beside it that has no tabs yet takes some first.
   */
  readonly room: (application: number, starting?: readonly number[]) => boolean;
  /** How many tabs hold a page that waits for the person, besides those of the ones `running`. */
  readonly waiting: (running: readonly number[]) => number;
  /** The applications whose page those tabs hold, by their ids. */
  readonly holders: (running: readonly number[]) => readonly number[];
  /**
   * The page the person gives back with Hand back of `application`: the first one of the tabs the
   * pane shows with it open, which its turn then works in. None while the pane shows no tab.
   */
  readonly given: (application: number) => WebContents | undefined;
  /**
   * The tabs beside each other that the turn of `application` took, its first one first. None before
   * it took any, or once it is over.
   */
  readonly turnsTabs: (application: number) => readonly number[];
  /** The application whose turn has the tabs that `tabId` stands in, if one does. */
  readonly turnIn: (tabId: number) => number | undefined;
  /** The turn of `application` is over, so it has its tabs no more, whoever's they are by then. */
  readonly turnOver: (application: number) => void;
  /** The first of the tabs the pane shows, or none while it shows no page. */
  readonly shown: () => number | undefined;
}

interface Page {
  readonly id: number;
  readonly isDestroyed: () => boolean;
}

interface Tabs {
  readonly page: Page;
  /** The browser profile its pages have the sign-ins of. */
  readonly profile: string;
}

export interface TabSets<T extends Tabs> {
  /** How many are kept besides those that turns work in, as each costs memory (kept-limit.ts). */
  readonly most: number;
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
  /**
   * Whether `tabs` stay though they wait for nobody: a phone holds a page there, a form is on its
   * way from one, the person is at their application and typed in a tab of their own there, or the
   * minute of the Undo of the application that left them runs. The last two hold them from every turn
   * but one `by` that application.
   */
  readonly held: (tabs: T, by?: number) => boolean;
  /** Hears that `application` has `tabs` from now on, whose pages of another one close. */
  readonly given: (tabs: T, application: number | undefined) => void;
}

export interface KeptTabs<T extends Tabs> extends Omit<KeptPages, "shown" | "given"> {
  /**
   * Gives a turn of `application` the tabs it works in to its end: its own, or some no page and no
   * other turn needs.
   */
  readonly take: (application: number) => T;
  /** The page Hand back of `application` gives, where the pane `shows` those tabs with it open. */
  readonly given: (application: number, shows?: T) => T["page"] | undefined;
  /** The tabs whose first page is `application`'s. */
  readonly of: (application: number | undefined) => T | undefined;
  /**
   * The tabs the pane shows with `application` open, or with none: its own, and no page of another
   * one's. Those it `shows` stay while no other has them, as once it left work.
   */
  readonly onShow: (application: number | undefined, shows?: T) => T | undefined;
  /**
   * The tabs for a page the person opens there, which no turn and no other application have: those
   * the pane `shows`, or its own.
   */
  readonly persons: (application: number | undefined, shows?: T) => T;
  readonly all: () => readonly T[];
  /** Closes every tab in the browser profile `profile`, which the person removed. */
  readonly leave: (profile: string) => void;
  /** Closes the tabs that wait for nobody, but those the pane `shows` and a few for the next turns. */
  readonly tidy: (shows?: T) => void;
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
  /** Whether `one` shows a page of `application`, or none since the person closed the first one. */
  const isPageOf = (one: T, application: number | undefined) => {
    const user = whose(one.page);
    return user === application || (user === undefined && leftBy(one) === application);
  };
  /** The tabs of no application, which show `application`'s page still, or a page of nobody's. */
  const nobodys = (application: number | undefined) =>
    tabs.find(
      (one) =>
        ownerOf(one) === undefined &&
        isPageOf(one, application) &&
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
  const given: KeptTabs<T>["given"] = (application, shows) => {
    const page = onShow(application, shows)?.page;
    if (page === undefined || page.isDestroyed()) return undefined;
    // A tab of nobody's becomes its own, or its turn could take another that is free.
    if (tabOwners.ownerOf(page.id) === undefined) tabOwners.bindPersons(page.id, application);
    return page;
  };
  /** The tabs `application` left as it left work, while no other one has them. */
  const left = (application: number) =>
    tabs.filter((one) => ownerOf(one) === undefined && leftBy(one) === application);
  return { fits, of, left, onShow, given };
}

/** What an application needs its tabs for. */
export interface Needs {
  /** Whether its page waits for the person, so no other application may use its tabs. */
  readonly holds: (application: number) => boolean;
  /** Whether a turn of it is under way, so no other one may take the tabs that turn has. */
  readonly works: (application: number) => boolean;
  /** Whether its line shows a form held on the tab `tabId`, which it needs that tab to send. */
  readonly holdsForm: (application: number, tabId: number) => boolean;
}

type Opened<T extends Tabs> = (page: T["page"]) => readonly Page[];

/** The pages of `tabs` that are still there. */
const idsIn = <T extends Tabs>(tabs: T | undefined, opened: Opened<T>) =>
  (tabs === undefined ? [] : [tabs.page, ...opened(tabs.page)]).flatMap((page) =>
    page.isDestroyed() ? [] : [page.id],
  );

/** How many sets that wait for nobody stay for the next turns, with the pages they still show. */
const SPARES = 5;

/** Which set the last turn of each application took, the latest at the end, and who has one now. */
function takenSets<T extends Tabs>(works: Needs["works"], opened: Opened<T>) {
  const taken = new Map<number, T>();
  // Those of the turns that are not over.
  const has = new Map<number, T>();
  const holderIn = (sets: ReadonlyMap<number, T>, one: T) =>
    [...sets].find(([, tabs]) => tabs === one)?.[0];
  const takerOf = (one: T) => holderIn(has, one);
  const leaves = (one: T) => {
    for (const sets of [taken, has]) {
      const holder = holderIn(sets, one);
      if (holder !== undefined) sets.delete(holder);
    }
  };
  return {
    by: (application: number) => taken.get(application),
    latest: () => [...taken.values()].at(-1),
    takes: (application: number, one: T) => {
      leaves(one);
      taken.delete(application);
      taken.set(application, one);
      has.set(application, one);
    },
    leaves,
    over: (application: number) => void has.delete(application),
    /** The set the turn of `application` has, bound to it or not yet. */
    now: (application: number) => has.get(application),
    /** The other application than `application` whose turn at work took `one`, if one did. */
    takenFrom: (application: number, one: T) => {
      const taker = takerOf(one);
      return taker !== undefined && taker !== application && works(taker) ? taker : undefined;
    },
    /**
     * Whether a turn of another application than `but` works in `one`. A turn takes tabs before it
     * binds them, so both the one that took them and the one they are bound to count.
     */
    inUse: (one: T, but?: number) =>
      [takerOf(one), ownerOf(one)].some((id) => id !== undefined && id !== but && works(id)),
    turnsTabs: (application: number) => idsIn(has.get(application), opened),
    turnIn: (tabId: number) => [...has].find(([, one]) => idsIn(one, opened).includes(tabId))?.[0],
  };
}

/**
 * The sets there are, and which of them turns took. A set stays in the profile it was made in, so at
 * the most the app keeps, one no page and no turn needs makes way for one in another profile. One
 * with pages opened from it never does, as the person may have typed in them.
 */
function shelf<T extends Tabs>(sets: TabSets<T>, needs: Needs, opened: Opened<T>) {
  const { holds, works, holdsForm } = needs;
  const tabs: T[] = [];
  const taken = takenSets(works, opened);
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
    const at = tabs.indexOf(one);
    // A close can lead to another tidy, as a phone lets its page go, which closed this one already.
    if (at === -1) return;
    tabs.splice(at, 1);
    taken.leaves(one);
    sets.close(one);
  };
  /** The sets no turn of another application than `application` works in. */
  const idle = (application: number | undefined) =>
    tabs.filter((one) => !taken.inUse(one, application));
  /** Whether as many sets as the app keeps wait beside those that turns work in. */
  const full = (application: number | undefined) => idle(application).length > sets.most;
  return {
    tabs,
    taken,
    holdsForm,
    free,
    spent,
    idle,
    full,
    spares,
    /** The sets that wait for the person beside those of the applications `running`. */
    heldBeside: (running: readonly number[]) =>
      tabs.filter((one) => {
        const owner = ownerOf(one);
        return !free(one) && (owner === undefined || !running.includes(owner));
      }),
    /** Makes a set for `application`, in the place of one that is `spent` once there are enough. */
    add: (application: number | undefined, mayDrop: (one: T) => boolean = () => true) => {
      const goes = (one: T) => mayDrop(one) && spent(one) && sets.alone(one) && !sets.held(one);
      const spare = full(application) ? idle(application).filter(goes) : [];
      const old = spares([...spare.filter((one) => one !== taken.latest()), ...spare]);
      if (old !== undefined) drop(old);
      const made = sets.open(sets.profileOf(application));
      tabs.push(made);
      return made;
    },
    leave: (profile: string) => {
      for (const one of tabs.filter((each) => each.profile === profile)) drop(one);
    },
    tidy: (shows?: T) => {
      const rest = idle(undefined).filter((one) => spent(one) && sets.alone(one));
      const over = rest.filter(
        (one) => one !== shows && one !== taken.latest() && !sets.undoing(one) && !sets.held(one),
      );
      for (const one of over.slice(0, Math.max(0, rest.length - SPARES))) drop(one);
    },
  };
}

/** Chooses the tabs of an application's turn: its own, or free ones, until it needs new ones. */
function choice<T extends Tabs>(
  sets: TabSets<T>,
  { tabs, taken, holdsForm, free, full, spares }: ReturnType<typeof shelf<T>>,
  { fits, of, left }: ReturnType<typeof tabsOf<T>>,
) {
  // A page on its way out would drop the form it sends, so a turn makes a set of its own instead.
  const mayHave = (one: T, application: number) =>
    free(one) && !taken.inUse(one, application) && !sets.held(one, application);
  const fitting = (from: readonly T[], application: number) =>
    spares(from.filter((one) => mayHave(one, application) && fits(one, application)));
  /**
   * The set of `application`: its own, or the one its turn has and did not bind yet. One another
   * turn at work took is that turn's from now on, so an application never has two. One with a form
   * on its own line stays, as its Send it needs it.
   */
  const ownOf = (application: number) => {
    const bound = of(application);
    if (bound !== undefined) {
      const taker = taken.takenFrom(application, bound);
      if (taker === undefined || holdsForm(application, bound.page.id)) return bound;
      tabOwners.bindPrimary(bound.page.id, taker);
    }
    const now = taken.now(application);
    // Its profile can change while its turn's last steps are under way.
    return now !== undefined && fits(now, application) ? now : undefined;
  };
  const next = (application: number) => {
    const own = ownOf(application);
    // Two turns never share a tab, so a form of its own there waits for the other one's end.
    if (own !== undefined && taken.takenFrom(application, own) === undefined) return own;
    const theirs = fitting(left(application), application);
    if (theirs !== undefined) return theirs;
    const before = [taken.by(application), taken.latest()].flatMap((one) => one ?? []);
    const one = fitting([...before, ...tabs], application);
    // There is room for one more set, so what Undo can bring back stays.
    return one !== undefined && sets.undoing(one) && !full(application) ? undefined : one;
  };
  /** The set `application` has already, which the page the person opens is bound to now. */
  const personsOwn = (application: number) => {
    const own = ownOf(application);
    if (own === undefined || ownerOf(own) === application) return own;
    tabOwners.bindPersons(own.page.id, application);
    sets.given(own, application);
    return own;
  };
  return { fitting, next, personsOwn };
}

/** Whether a turn finds tabs beside those of the turns at work and of those that start with it. */
const roomIn =
  <T extends Tabs>(
    { most, held }: Pick<TabSets<T>, "most" | "held">,
    { taken, free, spent, idle }: ReturnType<typeof shelf<T>>,
    { fits, of }: ReturnType<typeof tabsOf<T>>,
  ): KeptPages["room"] =>
  (application, starting = []) => {
    const others = starting.filter((one) => one !== application);
    const there = idle(application);
    // Tabs that stay though they wait for nobody take no form's place, and no other turn gets them.
    const left = there.filter((one) => {
      const owner = ownerOf(one);
      const counts = !free(one) || !held(one, application);
      return counts && (owner === undefined || !others.includes(owner));
    });
    const usable = left.filter((one) => (free(one) && fits(one, application)) || spent(one));
    const need = others.filter((one) => of(one) === undefined && taken.now(one) === undefined);
    const waiting = left.length - Math.min(need.length, usable.length);
    const own = of(application);
    return (
      waiting <= most || (own !== undefined && there.includes(own)) || usable.length > need.length
    );
  };

/**
 * Tabs made by `sets`, kept while an application has `needs` of them. `opened` gives the pages opened
 * from the first one, and `whose` the application whose page the first one shows, which can be the
 * one before's.
 */
export function keptTabs<T extends Tabs>(
  sets: TabSets<T>,
  needs: Needs,
  opened: Opened<T>,
  whose: Whose<T>,
): KeptTabs<T> {
  const shelved = shelf(sets, needs, opened);
  const { tabs, taken, full, heldBeside, add, leave, tidy } = shelved;
  const found = tabsOf(tabs, whose, sets.profileOf);
  const { of, onShow, given } = found;
  const { fitting, next, personsOwn } = choice(sets, shelved, found);
  const persons = (application: number | undefined, shows?: T) => {
    const own = application === undefined ? undefined : personsOwn(application);
    if (own !== undefined) return own;
    const left = onShow(application, shows);
    if (left !== undefined) {
      sets.given(left, application);
      return left;
    }
    const latest = taken.latest();
    const others = (one: T) => one !== latest;
    // Tabs of another application would show nothing where there is none yet to bind them to.
    const spare =
      !full(application) || application === undefined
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
    tidy,
    given,
    of,
    all: () => tabs,
    turnsTabs: taken.turnsTabs,
    turnIn: taken.turnIn,
    turnOver: taken.over,
    room: roomIn(sets, shelved, found),
    waiting: (running) => heldBeside(running).length,
    holders: (running) => [...new Set(heldBeside(running).flatMap((one) => ownerOf(one) ?? []))],
    // One more than the app keeps is better than a form lost, for the person's page as here.
    take: (application) => {
      const has = next(application) ?? add(application);
      taken.takes(application, has);
      // Tabs that were its own pass to no one, so no page there closes.
      if (ownerOf(has) === application) return has;
      // Its own at once, so nothing the person does on a page of nobody's reaches the turn.
      if (ownerOf(has) === undefined) tabOwners.bindPrimary(has.page.id, application);
      sets.given(has, application);
      return has;
    },
  };
}
