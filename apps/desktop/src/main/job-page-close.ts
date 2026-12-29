// The runs' side of the person's close of a browser page, or of all of a browser profile's (DESIGN.md,
// the browser pane and Settings): not while the agent works on its application or a form waits
// there, and with no turn that starts meanwhile.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { ClosePage, PageClosed, PageKept } from "../shared/page-close.ts";
import { barMoved, pageLetGo } from "./fill-control.ts";
import { activityOf, type Runs } from "./job-tools.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

/** The page in the tab, as the browser knows it at each moment. */
export interface OpenPage {
  /** Which page it is, by how many its tab showed. */
  readonly visit: () => number;
  /** Whether a form may be started there. */
  readonly started: () => boolean;
  /** Whether a form the person sent from it has no answer yet, which closing it drops. */
  readonly sending: () => boolean;
  /** The person used it, which takes the page they gave back from the waiting line. */
  readonly used: () => void;
  /** Closes it, and gives whether its tab stays with no page. It fails once `over` aborts. */
  readonly close: (over: AbortSignal) => Promise<boolean>;
}

/** How long a page may take to close. No turn starts meanwhile, and one that hangs never ends. */
export const CLOSE_LIMIT_MS = 5000;

/** How long the delete of a profile's data may take, as no turn starts meanwhile either. */
export const CLEAR_LIMIT_MS = 60_000;

/** How many more pages than a profile had may open and close before Clear data gives up. */
const MORE_PAGES = 10;

/** Runs `step` within `limit`, and fails with `late` also when nothing hears that it is over. */
async function inTime<T>(
  step: (over: AbortSignal) => Promise<T>,
  limit: number,
  late: string,
): Promise<T> {
  const over = new AbortController();
  const { promise: ends, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const reason = new Error(late);
    over.abort(reason);
    reject(reason);
  }, limit);
  try {
    return await Promise.race([step(over.signal), ends]);
  } finally {
    clearTimeout(timer);
  }
}

const closed = (page: OpenPage): Promise<boolean> =>
  inTime((over) => page.close(over), CLOSE_LIMIT_MS, "The page did not close in time");

/** A page of a browser profile. */
export interface ProfilePage {
  readonly tab: number;
  /** The one it is of, at work or not, or none for a page nobody's. */
  readonly application: number | undefined;
  /** Whether the tab has no page now, so nothing there closes. */
  readonly empty: boolean;
  readonly page: OpenPage;
}

/** What keeps a page of `application`, or of none, in its browser profile. */
export interface KeptThere {
  readonly application: number | undefined;
  readonly why: PageKept;
}

/** A browser profile's pages now, and whether an application's pages open there. */
export interface ProfileTabs {
  readonly pages: () => readonly ProfilePage[];
  readonly uses: (application: number) => boolean;
}

export interface PageClosing {
  /** What keeps `page` in the tab `tab` open now. */
  readonly keepsPage: (tab: number, page: Pick<OpenPage, "sending">) => PageKept | null;
  /** Closes `page` while no turn starts, unless something keeps it or the person has to say yes. */
  readonly closesPage: (close: ClosePage, page: OpenPage) => Promise<PageClosed>;
  /** What keeps pages in the browser profile of `tabs` now, once for each application. */
  readonly keptIn: (tabs: ProfileTabs) => readonly KeptThere[];
  /**
   * Closes every page of a browser profile, then runs `clear`, while no turn starts. Where anything
   * keeps a page there, by then too, it goes no further and answers with that. `clear` deletes
   * nothing once `over` aborts, as the person may have signed in again by then.
   */
  readonly clearsPages: (
    tabs: ProfileTabs,
    clear: (over: AbortSignal) => Promise<void>,
  ) => Promise<readonly KeptThere[]>;
  /** No page of `application` is left in its tab, so another application may have the tab. */
  readonly pageLetGo: (application: number) => void;
}

interface Clearing extends Pick<PageClosing, "keptIn"> {
  readonly closes: (tab: number, page: OpenPage) => Promise<void>;
  readonly clear: (over: AbortSignal) => Promise<void>;
}

const openIn = (tabs: ProfileTabs) => tabs.pages().filter(({ empty }) => !empty);

/** A phone, a look for jobs or a page itself goes on while another page closes, so each step looks. */
async function clearedPages(
  tabs: ProfileTabs,
  { keptIn, closes, clear }: Clearing,
): Promise<readonly KeptThere[]> {
  let cleared = false;
  for (let more = openIn(tabs).length + MORE_PAGES; more >= 0; more--) {
    const kept = keptIn(tabs);
    // A page that came as the data went is a newer one, which stays with what it holds.
    if (kept.length > 0) return cleared ? [] : kept;
    const [next] = openIn(tabs);
    if (next !== undefined) {
      await closes(next.tab, next.page);
      continue;
    }
    await inTime(clear, CLEAR_LIMIT_MS, "The delete of the data did not end in time");
    cleared = true;
    if (openIn(tabs).length === 0) return [];
  }
  throw new Error("Pages kept opening in the profile");
}

type Turns = Pick<Runs, "working" | "driven" | "quitting"> & {
  readonly options: Pick<Runs["options"], "heldForms" | "changed">;
};

/** `freed` hears that a first tab has no page any more, so the next in the line may have its tabs. */
export function pageClosing(runs: Turns, starting: OneAtATime, freed: () => void): PageClosing {
  const { heldForms, changed } = runs.options;
  const keepsPage: PageClosing["keepsPage"] = (tab, { sending }) => {
    const application = tabOwners.ownerOf(tab);
    if (application !== undefined) {
      // The agent works in no tab the person opened.
      if (!tabOwners.isOwn(tab) && activityOf(runs, application).working) return "working";
      if (heldForms(application, tab).size > 0) return "held";
    }
    return sending() ? "sending" : null;
  };
  const keptIn: PageClosing["keptIn"] = ({ pages, uses }) => {
    const kept = new Map<number | undefined, PageKept>();
    for (const { tab, application, page, empty } of pages()) {
      // What a page sent as it closed is no form that a close could still drop.
      const why = keepsPage(tab, empty ? { sending: () => false } : page);
      if (why !== null && !kept.has(application)) kept.set(application, why);
    }
    // A turn may be about to open its first page there.
    for (const application of [...runs.working.keys(), ...runs.driven.keys()])
      if (uses(application) && activityOf(runs, application).working)
        kept.set(application, "working");
    return [...kept].map(([application, why]) => ({ application, why }));
  };
  const closes = async (tab: number, page: OpenPage) => {
    const application = tabOwners.ownerOf(tab);
    // A fill works in the first tab, so one asked for before this press takes no tab after it.
    if (application !== undefined && !tabOwners.isChild(tab)) {
      barMoved(runs, application);
      page.used();
    }
    if (await closed(page)) {
      tabOwners.emptied(tab);
      freed();
    }
    if (application !== undefined) changed(application);
  };
  return {
    keepsPage,
    keptIn,
    clearsPages: (tabs, clear) =>
      starting.inTurn(() => clearedPages(tabs, { keptIn, closes, clear })),
    pageLetGo: (application) => pageLetGo(runs, application),
    closesPage: ({ tab, yesTo }, page) =>
      starting.inTurn(async () => {
        const kept = keepsPage(tab, page);
        if (kept !== null) return kept;
        const visit = page.visit();
        if (yesTo === null && page.started()) return { asks: visit };
        if (yesTo !== null && yesTo !== visit) return "moved";
        await closes(tab, page);
        return "closed";
      }),
  };
}
