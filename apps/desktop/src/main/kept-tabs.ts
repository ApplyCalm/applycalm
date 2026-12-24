// The browser each application's page stays in. A page that waits for the person, as a filled form
// does, stays as it is while the next application's turn works in another one (ARCHITECTURE §4.1).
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
  /** The tabs for a page the person opens there, which the agent and no other application have. */
  readonly persons: (application: number | undefined) => T;
  readonly all: () => readonly T[];
}

/** Finds in `tabs` those of an application. `whose` gives the application whose page one shows. */
function tabsOf<T extends Tabs>(
  tabs: readonly T[],
  whose: (page: T["page"]) => number | undefined,
) {
  const ownerOf = ({ page }: T) => tabOwners.ownerOf(page.id);
  const of = (application: number | undefined) =>
    application === undefined ? undefined : tabs.find((one) => ownerOf(one) === application);
  /** The tabs of no application, which show `application`'s page still, or a page of nobody's. */
  const nobodys = (application: number | undefined) =>
    tabs.find((one) => ownerOf(one) === undefined && whose(one.page) === application);
  const onShow: KeptTabs<T>["onShow"] = (application, shows) => {
    const own = of(application);
    if (own === undefined)
      return shows !== undefined && ownerOf(shows) === undefined ? shows : nobodys(application);
    const user = whose(own.page);
    return user === undefined || user === application ? own : undefined;
  };
  return { ownerOf, of, nobodys, onShow };
}

/**
 * Tabs made by `open`. `holds` tells whether the page of an application waits for the person, so no
 * other application may use its tabs, `opened` gives the pages opened from the first one, and
 * `whose` the application whose page the first one shows, which can be the one before's.
 */
export function keptTabs<T extends Tabs>(
  open: () => T,
  holds: (application: number) => boolean,
  opened: (page: T["page"]) => readonly Page[],
  whose: (page: T["page"]) => number | undefined,
): KeptTabs<T> {
  const tabs: T[] = [];
  let agents: T | undefined;
  const add = () => {
    const made = open();
    tabs.push(made);
    return made;
  };
  const { ownerOf, of, nobodys, onShow } = tabsOf(tabs, whose);
  const free = (one: T) => {
    const owner = ownerOf(one);
    return owner === undefined || !holds(owner);
  };
  const next = (application: number) =>
    of(application) ?? (agents !== undefined && free(agents) ? agents : tabs.find(free));
  const persons = (application: number | undefined) => {
    const has = of(application) ?? nobodys(application);
    if (has !== undefined) return has;
    const spare =
      tabs.length <= MOST_KEPT ? undefined : tabs.find((one) => one !== agents && free(one));
    const made = spare ?? add();
    if (application !== undefined) tabOwners.bindPersons(made.page.id, application);
    return made;
  };
  return {
    onShow,
    persons,
    given: (application, shows) => {
      const page = onShow(application, shows)?.page;
      if (page === undefined || page.isDestroyed()) return undefined;
      // A tab of nobody's becomes its own, or its turn could take another that is free.
      if (tabOwners.ownerOf(page.id) === undefined) tabOwners.bindPersons(page.id, application);
      return page;
    },
    agents: () => (agents ??= add()),
    made: () => agents,
    of,
    all: () => tabs,
    agentTabs: () =>
      agents === undefined
        ? []
        : [agents.page, ...opened(agents.page)].flatMap((page) =>
            page.isDestroyed() ? [] : [page.id],
          ),
    room: (application) => tabs.length <= MOST_KEPT || next(application) !== undefined,
    waiting: (running) => {
      const held = tabs.filter((one) => !free(one));
      return held.filter((one) => ownerOf(one) !== running).length;
    },
    // One more than the app keeps is better than a form lost.
    take: (application) => {
      agents = next(application) ?? add();
      // Its own at once, so nothing the person does on a page of nobody's reaches the turn.
      if (ownerOf(agents) === undefined) tabOwners.bindPrimary(agents.page.id, application);
    },
  };
}
