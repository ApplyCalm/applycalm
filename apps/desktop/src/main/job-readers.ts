// Per-application page reader lifecycle: keeps one active reader for each application at work, and
// each application's named hosts once its reader is gone (ARCHITECTURE §4.4, Next 42).
import { dropForms } from "@applycalm/browser-engine/held";
import { readableFor } from "@applycalm/browser-engine/page-owners";
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import { type TabMemory, tabMemory } from "./job-tab-memory.ts";
import type { KeptPages } from "./kept-tabs.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { PersonReads } from "./page-point.ts";
import { cleanup } from "./turn-ends.ts";

export interface ReaderManager {
  readonly currentApplication: () => number | undefined;
  /** The application owning `tabId`, a tab a page opened, or else the first tab's last user. */
  readonly userOf: (tabId?: number) => number | undefined;
  /**
   * The application whose Send it may send a form held on `tabId`: while an application's turn
   * starts in those tabs, only that one, as its agent drops every form held there once it has the
   * task (Next 342).
   */
  readonly sendsOn: (tabId: number) => number | undefined;
  /**
   * The reader of `page` for the turn of `application` that works there. It forgets what the turn
   * read once that has `ended`, as the text can hold what the person typed.
   */
  readonly readerFor: (
    application: number,
    page: WebContents,
    ended: AbortSignal,
  ) => Promise<PageReader>;
  /** The page of tab `tabId` as the turn that works there has it, and that turn's application. */
  readonly readingOn: (
    tabId: number,
  ) => { readonly application: number; readonly page: object } | undefined;
  /** The hosts that pages of other sites, read for `application`, led to since the app started. */
  readonly ledHosts: (application: number) => readonly string[];
  /** The tab's reader for the person of `application`, which takes no tab, or none while it has none. */
  readonly personReads: PersonReads;
  /** Reads `page` once for a list of jobs the person opened, whoever's reader it has. */
  readonly readOnce: ReadsOnce;
  /** Gives the tab `application`'s turn opened back to the application that had it before. */
  readonly giveBack: (application: number) => void;
  /** Names `application` the tab's last user no more, nor gives the tab back to it, as it left work. */
  readonly forget: (application: number) => void;
  /** Keeps nothing more of `application`, which the person deleted. */
  readonly drop: (application: number) => void;
  /** Gives `application`, back at work, the tabs it left with that no other used since. */
  readonly returns: (application: number) => void;
  /**
   * Keeps the tab `tabId` lent to `application` its own after its turn, as a form on its line came
   * from it.
   */
  readonly keep: (application: number, tabId: number) => void;
  /**
   * The start of `application`'s turn ended, as its harness handed its agent the task or the turn
   * ended first. With `takes`, its agent takes the tab its tools opened, so every form held on its
   * tabs drops.
   */
  readonly startEnded: (application: number, takes: boolean) => void;
}

/** Runs `use` with a reader of `page`, and closes the reader if it was made for that. */
export type ReadsOnce = <T>(
  page: WebContents,
  use: (reader: PageReader) => Promise<T>,
) => Promise<T>;

/** A reader, with the page it reads and the application it reads for. */
interface Reading {
  readonly application: number;
  readonly page: WebContents;
  readonly reader: PageReader;
}

/** The page an application's last turn works on, the end of that turn, and its reader if any. */
interface TurnsPage extends Pick<Reading, "application" | "page"> {
  /** The id of the page, which it tells no more once it is gone. */
  readonly tab: number;
  readonly ended: AbortSignal;
  reading?: Reading | undefined;
}

/** The readings of each application's last turn, and the person's, one for each page at most. */
function openReadings() {
  const turns = new Map<number, TurnsPage>();
  let persons: Reading | undefined;
  const closes = (goes: (turn: TurnsPage) => boolean) => {
    for (const [id, turn] of turns) if (goes(turn)) turns.delete(id);
  };
  return {
    all: () =>
      new Set([...turns.values()].flatMap(({ reading }) => reading ?? []).concat(persons ?? [])),
    readingOn: (tabId: number) => [...turns.values()].find(({ tab }) => tab === tabId),
    ofTurn: (application: number) => turns.get(application)?.reading,
    /** Lets go of `reading`, whose turn still has its page. */
    leaves: (reading: Reading) => {
      for (const turn of turns.values()) if (turn.reading === reading) turn.reading = undefined;
      if (persons === reading) persons = undefined;
    },
    /** Another reader of `page` than that of `application` goes, whoever asked for it. */
    passes: (page: WebContents, application: number) => {
      closes((turn) => turn.page === page && turn.application !== application);
      if (persons?.page === page && persons.application !== application) persons = undefined;
    },
    /** What stood in the place of the next reading goes: with `ended` a turn's, or the person's. */
    clears: (application: number, ended: AbortSignal | undefined) => {
      if (ended === undefined) persons = undefined;
      else closes((turn) => turn.application === application || turn.ended.aborted);
    },
    opens: (reading: Reading, ended: AbortSignal | undefined) => {
      const { application, page } = reading;
      if (ended === undefined) persons = reading;
      else turns.set(application, { application, page, tab: page.id, ended, reading });
    },
  };
}

/**
 * The reader of each application's turn, and the person's while they point at a page. A page has one
 * reader at most, so both use it where the page is the same. That of a turn that is over stays until
 * another turn asks for one. Each application's named hosts are kept across switches.
 */
function tabReaders(hosts: TabMemory) {
  const { all, readingOn, ofTurn, leaves, passes, clears, opens } = openReadings();
  // A turn that starts as the person's reader opens waits, or it would get the one closing.
  const { inTurn } = oneAtATime();
  /** Opens a reader for the turn that has `ended` once it is over, or without one for the person. */
  const open = async (page: WebContents, application: number, ended?: AbortSignal) => {
    const before = all();
    const fits = [...before].find((one) => one.page === page && one.application === application);
    passes(page, application);
    clears(application, ended);
    if (fits !== undefined) opens(fits, ended);
    // A form held for another application stays on its line until this turn's harness hands the
    // agent the task, which drops it, so a harness that fails before then leaves it (§4.4).
    for (const one of before) hosts.keep(one);
    const now = all();
    await cleanup(
      [...before].filter((one) => !now.has(one)).map((one) => () => one.reader.close()),
    );
    if (fits !== undefined) return fits.reader;
    const reader = pageReaderFor(page, READ_LIMIT_MS, hosts.named(application), application);
    opens({ application, page, reader }, ended);
    return reader;
  };
  /** The reader of the page on show for a person who points at it, only while it is their form's. */
  const personReads: PersonReads = async (application, page) =>
    tabOwners.ownerOf(page.id) === application ? inTurn(() => open(page, application)) : undefined;
  /** The reader `page` has, or none once the page is no longer its application's, as it closes. */
  const readingNow = async (page: WebContents) => {
    const has = [...all()].find((one) => one.page === page);
    if (has === undefined || readableFor(page, has.application)) return has;
    leaves(has);
    hosts.keep(has);
    await has.reader.close();
    return undefined;
  };
  const readOnce: ReadsOnce = (page, use) =>
    inTurn(async () => {
      const has = await readingNow(page);
      if (has !== undefined) return use(has.reader);
      const reader = pageReaderFor(page, READ_LIMIT_MS);
      try {
        return await use(reader);
      } finally {
        await reader.close();
      }
    });
  return {
    drop: hosts.drop,
    turns: async (page: WebContents, application: number, ended: AbortSignal) =>
      forgottenAt(ended, await inTurn(() => open(page, application, ended))),
    readingOn,
    personReads,
    readOnce,
    ledHosts: (application: number) => {
      const now = ofTurn(application)?.reader.ledHosts() ?? [];
      return [...hosts.led(application), ...now];
    },
  };
}

/**
 * Each application with a tab a page opened, among the tabs the turn of `application` took. It hears
 * that the turn's start began or ended, as its forms there wait meanwhile (Next 342).
 */
function childOwnersOn(kept: TurnForms["kept"], application: number): ReadonlySet<number> {
  if (kept === undefined) return tabOwners.childOwners();
  const children = kept.turnsTabs(application).filter((tabId) => tabOwners.isChild(tabId));
  return new Set(children.flatMap((tabId) => tabOwners.ownerOf(tabId) ?? []));
}

/** A tab a turn took from `from`, another application or its own while the person alone used it. */
interface Lent {
  readonly tab: number;
  readonly from: number;
  readonly persons: boolean;
}

/** Whether `application` has a tab besides `but` that no page and no person opened beside one. */
const hasFirstTab = (application: number, but: number): boolean =>
  [...tabOwners.tabsOfOwner(application)].some(
    (tab) => tab !== but && !tabOwners.isChild(tab) && !tabOwners.isBeside(tab),
  );

/**
 * Whether the tab `lent` goes back to the application that had it. It stays once that one's turn
 * has another, bound yet or not, and what it held here drops, as a start in its place would drop
 * it. It stays too once only the person has another there, unless a form waits for its Send it.
 */
function goesBack({ tab, from }: Lent, { kept, heldForms }: Partial<TurnForms>): boolean {
  const forms = heldForms?.(from, tab) ?? new Set<string>();
  if (kept?.turnsTabs(from).some((one) => one !== tab) === true) {
    dropForms(forms);
    return false;
  }
  return forms.size > 0 || !hasFirstTab(from, tab);
}

/** The application that last used a first tab. `changed` hears of it as such a tab passes on. */
function tabUser(changed: (application: number) => void, memory: TabMemory) {
  let user: number | undefined;
  return {
    now: () => user,
    /** Binds the tab, by a turn or, with `persons`, as one the person alone used. */
    bind: (application: number, tabId: number, persons = false) => {
      const before = tabOwners.ownerOf(tabId);
      if (persons) tabOwners.bindPersons(tabId, application);
      else tabOwners.bindPrimary(tabId, application);
      user = application;
      memory.uses(application);
      if (before === application) return;
      if (before !== undefined) changed(before);
      changed(application);
    },
    forget: (application: number) => {
      if (user === application) user = undefined;
    },
    /** `application` is back at work with the tabs it left with. */
    returns: (application: number) => {
      user = application;
      memory.uses(application);
    },
  };
}

/** The application of each tab, and the last `user` of the one tab where none are `kept`. */
const usersOf = (kept: TurnForms["kept"], user: () => number | undefined) => (tabId?: number) => {
  if (tabId === undefined) return user();
  const alone = kept === undefined && !tabOwners.isChild(tabId);
  return alone ? user() : tabOwners.ownerOf(tabId);
};

/** What tells the forms on the tabs of a turn from all others. */
interface TurnForms {
  readonly kept?: Pick<KeptPages, "turnsTabs" | "turnIn">;
  readonly heldForms: (application: number, tabId?: number) => ReadonlySet<string>;
}

/**
 * The forms of any of `applications` held on the tabs that the turn of `application` took, or
 * undefined for all where there is one tab.
 */
const formsThere = (
  { kept, heldForms }: Partial<TurnForms>,
  application: number,
  applications: Iterable<number>,
): ReadonlySet<string> | undefined => {
  if (kept === undefined || heldForms === undefined) return undefined;
  const tabs = kept.turnsTabs(application);
  return new Set(
    [...applications].flatMap((id) => tabs.flatMap((tabId) => [...heldForms(id, tabId)])),
  );
};

/** The applications whose turn starts on a tab, until its harness hands its agent the task. */
export function startsIn(kept: TurnForms["kept"]) {
  // Each with the applications that heard of its start, which hear of its end.
  const starting = new Map<number, ReadonlySet<number>>();
  return {
    /** Notes the start, and gives what tells those with forms there, once for each start. */
    begins: (application: number) => {
      const again = starting.has(application);
      if (!again) starting.set(application, new Set());
      return (changed: (owner: number) => void) => {
        if (again) return;
        const told = childOwnersOn(kept, application);
        starting.set(application, told);
        for (const owner of told) changed(owner);
      };
    },
    /** Gives those who hear of the end, also of a page opened there since. */
    ends: (application: number) => {
      const told = starting.get(application);
      if (told === undefined) return [];
      const owners = [...new Set([...told, ...childOwnersOn(kept, application)])];
      starting.delete(application);
      return owners;
    },
    /** The one whose turn starts in the tabs `tabId` stands in, if one does. */
    on: (tabId: number) => {
      if (kept === undefined) return [...starting.keys()].at(-1);
      const application = kept.turnIn(tabId);
      return application !== undefined && starting.has(application) ? application : undefined;
    },
  };
}

/**
 * Keeps a reader for each application at work and its named hosts across switches, and tells
 * `changed` of each application a tab passes from or to, as its held forms' Send it waits while
 * another application's turn has the tab (Next 340). A turn's start or end touches the tabs `beside`
 * says it took, and those of the other applications stay as they are.
 */
export function readerManager(
  changed: (application: number) => void,
  beside: Partial<TurnForms> = {},
): ReaderManager {
  const { kept } = beside;
  const memory = tabMemory();
  const { turns, ...shared } = tabReaders(memory);
  const user = tabUser(changed, memory);
  const { bind } = user;
  // The tab each application's turn took from another, by the application of that turn.
  const lent = new Map<number, Lent>();
  const starts = startsIn(kept);
  // Lent by the application that has the tab, not one that left work since it last used it.
  const lend = (application: number, tab: number) => {
    const from = tabOwners.ownerOf(tab);
    const persons = tabOwners.turnOf(tab) === undefined;
    lent.delete(application);
    if (from !== undefined && (from !== application || persons))
      lent.set(application, { tab, from, persons });
    // Told once the start is noted, so an application that reads its forms then finds them waiting.
    const tells = starts.begins(application);
    bind(application, tab);
    tells(changed);
  };
  const userOf = usersOf(kept, user.now);
  return {
    currentApplication: user.now,
    userOf,
    // A turn drops no form of the tabs apart from its own, so their Send it waits for none.
    sendsOn: (tabId) => starts.on(tabId) ?? userOf(tabId),
    readerFor: async (application, page, ended) => {
      // Lent before the reader it had closes, so a Send it pressed meanwhile finds the tab lent.
      lend(application, page.id);
      return turns(page, application, ended);
    },
    ...shared,
    // The reader stays until the next turn asks for one, as no tool of a turn over reads with it.
    giveBack: (application) => {
      const from = lent.get(application);
      const lends = from !== undefined && tabOwners.ownerOf(from.tab) === application;
      if (lends && goesBack(from, beside)) bind(from.from, from.tab, from.persons);
      lent.delete(application);
    },
    forget: (application) => {
      for (const [to, { from }] of lent) if (from === application) lent.delete(to);
      user.forget(application);
    },
    returns: (application) => {
      if (!tabOwners.returnOwner(application)) return;
      user.returns(application);
      changed(application);
    },
    keep: (application, tabId) => {
      if (lent.get(application)?.tab === tabId) lent.delete(application);
    },
    // A form dropped tells its application once its end is noted, so a start that drops them tells
    // no one, lest a card read before that note offers Send it on a form gone.
    startEnded: (application, takes) => {
      if (takes) lent.delete(application);
      if (takes) dropForms(formsThere(beside, application, memory.had()));
      const told = starts.ends(application);
      if (!takes) for (const owner of told) changed(owner);
    },
  };
}

/**
 * `reader` for a turn, which forgets what the turn read once it has `ended`, as that text can hold
 * what the person typed.
 */
function forgottenAt(ended: AbortSignal, reader: PageReader): PageReader {
  ended.addEventListener("abort", () => void reader.forget(), { once: true });
  return reader;
}

/** Which application has a tab, as the runs tell the rest of the app. */
export interface TabUsers {
  /** The application owning `tabId` (child tab or primary), or undefined when none did since start. */
  readonly tabUser: (tabId?: number) => number | undefined;
  /** The application whose Send it may send a form held on `tabId` now. */
  readonly sendsOn: (tabId: number) => number | undefined;
  /**
   * Gives `application`, moved back to work, the tabs it left with, as its form may still be there,
   * unless another application used them since.
   */
  readonly returnToWork: (application: number) => void;
  readonly personReads: PersonReads;
  readonly readOnce: ReadsOnce;
}

export const tabUsers = (readers: ReaderManager): TabUsers => ({
  tabUser: readers.userOf,
  sendsOn: readers.sendsOn,
  returnToWork: readers.returns,
  personReads: readers.personReads,
  readOnce: readers.readOnce,
});
