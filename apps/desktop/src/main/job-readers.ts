// Per-application page reader lifecycle: keeps the agent's one active reader while preserving each
// application's named hosts across application switches (ARCHITECTURE §4.4, Next 42).
import { dropForms } from "@applycalm/browser-engine/held";
import { readableFor } from "@applycalm/browser-engine/page-owners";
import { type PageReader, pageReaderFor, READ_LIMIT_MS } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import { formsBeside, type KeptForms, waitsApart } from "./kept-tabs.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { PersonReads } from "./page-point.ts";

export interface ReaderManager {
  readonly currentApplication: () => number | undefined;
  /** The application owning `tabId`, a tab a page opened, or else the first tab's last user. */
  readonly userOf: (tabId?: number) => number | undefined;
  /**
   * The application whose Send it may send a form held on `tabId`: while an application's turn
   * starts on the first tab, only that one, as its agent drops every form held once it has the task
   * (Next 342).
   */
  readonly sendsOn: (tabId: number) => number | undefined;
  readonly readerFor: (application: number) => Promise<PageReader>;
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
  /** Gives `application`, back at work, the tabs it left with that no other used since. */
  readonly returns: (application: number) => void;
  /** Keeps the tab lent to `application` its own after its turn, as a form on its line came from it. */
  readonly keep: (application: number) => void;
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

/** Hosts of each application, kept once the reader that found them is gone. */
function hostsKept() {
  const byApp = new Map<number, ReadonlySet<string>>();
  const of = (application: number): readonly string[] => [...(byApp.get(application) ?? [])];
  return {
    of,
    keep: (application: number, hosts: readonly string[]) => {
      byApp.set(application, new Set([...of(application), ...hosts]));
    },
  };
}

/** The hosts the readers of each application found, by its links and by the pages that led to them. */
function hostsFound() {
  const [named, led] = [hostsKept(), hostsKept()];
  return {
    named: named.of,
    led: led.of,
    keep: ({ application, reader }: Reading) => {
      named.keep(application, reader.namedHosts());
      led.keep(application, reader.ledHosts());
    },
  };
}

/**
 * The agent's reader, and the person's while they point at a page kept beside the agent's. A page
 * has one reader at most, so both use it where the page is the same. Each application's named
 * hosts are kept across switches.
 */
function tabReaders() {
  const hosts = hostsFound();
  const now: Record<"agents" | "persons", Reading | undefined> = {
    agents: undefined,
    persons: undefined,
  };
  // A turn that starts as the person's reader opens waits, or it would get the one closing.
  const { inTurn } = oneAtATime();
  const open = async (whose: keyof typeof now, page: WebContents, application: number) => {
    const before = [now.agents, now.persons];
    const fits = before.find((one) => one?.page === page && one.application === application);
    // Another application's reader of the page goes, whoever asked for it.
    if (now.agents !== fits && now.agents?.page === page) now.agents = undefined;
    if (now.persons !== fits && now.persons?.page === page) now.persons = undefined;
    now[whose] = fits;
    // A form held for another application stays on its line until this turn's harness hands the
    // agent the task, which drops it, so a harness that fails before then leaves it (§4.4).
    for (const one of new Set(before)) {
      if (one === undefined) continue;
      hosts.keep(one);
      if (one !== now.agents && one !== now.persons) await one.reader.close();
    }
    if (fits !== undefined) return fits.reader;
    const reader = pageReaderFor(page, READ_LIMIT_MS, hosts.named(application), application);
    now[whose] = { application, page, reader };
    return reader;
  };
  /** The reader of the page on show for a person who points at it, only while it is their form's. */
  const personReads: PersonReads = async (application, page) =>
    tabOwners.ownerOf(page.id) === application
      ? inTurn(() => open("persons", page, application))
      : undefined;
  /** The reader `page` has, or none once the page is no longer its application's, as it closes. */
  const readingNow = async (page: WebContents) => {
    const has = [now.agents, now.persons].find((one) => one?.page === page);
    if (has === undefined || readableFor(page, has.application)) return has;
    if (now.agents === has) now.agents = undefined;
    if (now.persons === has) now.persons = undefined;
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
    agents: (page: WebContents, application: number) =>
      inTurn(() => open("agents", page, application)),
    personReads,
    readOnce,
    ledHosts: (application: number) => {
      const reading = now.agents?.application === application ? now.agents.reader : undefined;
      return [...hosts.led(application), ...(reading?.ledHosts() ?? [])];
    },
  };
}

// Each application with a tab a page opened hears a turn's start began or ended, as its forms there
// wait meanwhile (Next 342).
function tellChildOwners(changed: (application: number) => void) {
  for (const owner of tabOwners.childOwners()) changed(owner);
}

/** A tab a turn took from `from`, another application or its own while the person alone used it. */
interface Lent {
  readonly tab: number;
  readonly from: number;
  readonly to: number;
  readonly persons: boolean;
}

/** The application that last used the first tab, which `changed` hears of as the tab passes on. */
function tabUser(tab: () => WebContents, changed: (application: number) => void) {
  let user: number | undefined;
  /** Every application that had the tab. */
  const all = new Set<number>();
  return {
    all,
    now: () => user,
    /** Binds the tab, by a turn or, with `persons`, as one the person alone used. */
    bind: (application: number, tabId = tab().id, persons = false) => {
      if (persons) tabOwners.bindPersons(tabId, application);
      else tabOwners.bindPrimary(tabId, application);
      const before = user;
      user = application;
      all.add(application);
      if (before === application) return;
      if (before !== undefined) changed(before);
      changed(application);
    },
    forget: (application: number) => {
      if (user === application) user = undefined;
    },
  };
}

/**
 * The application of each tab. A turn takes the tab its application had before its tools open it, so
 * where each application has a tab, the last `user` of the agent's is late.
 */
const usersOf = (kept: KeptForms["kept"], user: () => number | undefined) => (tabId?: number) => {
  if (tabId === undefined) return user();
  const owner = tabOwners.ownerOf(tabId);
  if (tabOwners.isChild(tabId) || waitsApart(kept, tabId)) return owner;
  return kept === undefined ? user() : (owner ?? user());
};

/**
 * Keeps the agent's reader while preserving named hosts per application across switches, and
 * tells `changed` of each application the tab passes from or to, as its held forms' Send it waits
 * while another application's turn has the tab (Next 340). The tabs `beside` keeps apart from the
 * agent's stay with their application, whoever works on the agent's.
 */
export function readerManager(
  tab: () => WebContents,
  changed: (application: number) => void,
  beside: Partial<KeptForms> = {},
): ReaderManager {
  const { kept } = beside;
  const { agents, ...shared } = tabReaders();
  const user = tabUser(tab, changed);
  const { bind } = user;
  let lent: Lent | undefined;
  // The application whose turn starts on the tab, until its harness hands its agent the task.
  let starting: number | undefined;
  // Lent by the application that has the tab, not one that left work since it last used it.
  const lend = (application: number) => {
    const { id } = tab();
    const from = tabOwners.ownerOf(id);
    const persons = tabOwners.turnOf(id) === undefined;
    const lends = from !== undefined && (from !== application || persons);
    lent = lends ? { tab: id, from, to: application, persons } : undefined;
    // Told once the start is noted, so an application that reads its forms then finds them waiting.
    const begins = starting === undefined;
    starting = application;
    bind(application);
    if (begins) tellChildOwners(changed);
  };
  const userOf = usersOf(kept, user.now);
  return {
    currentApplication: user.now,
    userOf,
    // A turn drops no form of the tabs apart from its own, so their Send it waits for none.
    sendsOn: (tabId) => (waitsApart(kept, tabId) ? userOf(tabId) : (starting ?? userOf(tabId))),
    readerFor: async (application: number) => {
      const page = tab();
      // Lent before the reader it had closes, so a Send it pressed meanwhile finds the tab lent.
      lend(application);
      return agents(page, application);
    },
    ...shared,
    // The reader stays until the next turn asks for one, as no tool of a turn over reads with it.
    giveBack: (application) => {
      if (lent?.to !== application) return;
      if (user.now() === application) bind(lent.from, lent.tab, lent.persons);
      lent = undefined;
    },
    forget: (application) => {
      if (lent?.from === application) lent = undefined;
      user.forget(application);
    },
    returns: (application) => {
      if (!tabOwners.returnOwner(application)) return;
      const { id } = tab();
      if (kept && tabOwners.ownerOf(id) !== application) return changed(application);
      bind(application, id, tabOwners.turnOf(id) === undefined);
    },
    keep: (application) => {
      if (lent?.to === application) lent = undefined;
    },
    // A form dropped tells its application once its end is noted, so a start that drops them tells
    // no one, lest a card read before that note offers Send it on a form gone.
    startEnded: (application, takes) => {
      if (takes) dropForms(formsBeside(beside, user.all));
      if (starting !== application) return;
      starting = undefined;
      if (!takes) tellChildOwners(changed);
    },
  };
}

/**
 * `reader` for a turn, which forgets what the turn read once it has `ended`, as that text can hold
 * what the person typed.
 */
export function forgottenAt(ended: AbortSignal, reader: PageReader): PageReader {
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
