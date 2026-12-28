// Showing more of a list ApplyCalm reads, page after page, until the person takes the tab or the
// list ends (ARCHITECTURE §6.6). Each press goes through the guard's one way to do it (§4.4).
import type { Act } from "@applycalm/browser-engine/guard/act";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { moreControls } from "@applycalm/browser-engine/more-controls";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { actsForMore, type MoreResult, type MoreScope } from "@applycalm/browser-engine/show-more";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { ListGoesOn } from "@applycalm/core/look-more";
import type { WebContents } from "electron";
import { tellsOf } from "./find-hold.ts";
import { readDrawn } from "./find-open.ts";
import {
  asksToSignIn,
  type ListRead,
  type OpenPage,
  type PageRead,
  readList,
  refusalOf,
  unlessMoved,
} from "./find-page.ts";
import { leadsToSignIn } from "./find-sign-in.ts";
import { type ListTells, listTellsOf, type Watch } from "./find-watch.ts";
import type { ReadsOnce } from "./job-readers.ts";

/** What a press on the page's way on came to. `none`: it shows none that ApplyCalm may press. */
export type Pressed = "acted" | "none" | Exclude<ListGoesOn, "end">;

/** What `came` of an act ends the search for a way on with, or nothing when the next is tried. */
function endsWith(came: MoreResult): Pressed | undefined {
  if ("acted" in came) return "acted";
  if ("handoff" in came) {
    if (came.handoff === "site_not_confirmed") return "away";
    return came.pagePosted === true ? "byHand" : undefined;
  }
  if ("failed" in came) return "byHand";
  if (came.refused === "enough_shown") return "more";
  if (came.refused === "persons_tab") return "taken";
  const isNext = ["only_shows_more", "nothing_more", "unknown_element"].includes(came.refused);
  return isNext ? undefined : "byHand";
}

/** Whether the guard kept a control from being pressed that a person may press. */
const isTheirs = (came: MoreResult, sure: boolean): boolean =>
  "handoff" in came || (sure && "refused" in came && came.refused === "only_shows_more");

/** What `read` gave of a page, or nothing when it failed, which `failed` hears of. */
async function orUnread<T>(
  read: () => Promise<T>,
  failed: (error: unknown) => void,
): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    failed(error);
    return undefined;
  }
}

/** Presses the first control of the page that the guard lets it, of those that may show more. */
export async function pressesMore(
  reader: Pick<PageReader, "snapshot" | "links">,
  act: (act: Act) => Promise<MoreResult>,
  expects: Watch["expects"],
  { stop, failed }: { readonly stop: AbortSignal; readonly failed: (error: unknown) => void },
): Promise<Pressed> {
  const seen = await orUnread(() => reader.snapshot(stop), failed);
  if (seen === undefined || !("read" in seen)) return "more";
  const links = reader.links();
  let byHand = false;
  for (const { ref, sure } of moreControls(seen.read.tree)) {
    const opens = links.get(ref);
    // It leads to a page no list is read on, as one that signs the person out.
    if (opens !== undefined && refusalOf(opens) !== undefined) {
      byHand = true;
      continue;
    }
    expects({ opens });
    const came = await act({ kind: "click", ref });
    const end = endsWith(came);
    if (end !== undefined) return end;
    byHand ||= isTheirs(came, sure);
  }
  return byHand ? "byHand" : "none";
}

/** The tab of a list as the reading of it needs it. */
export interface ListTab {
  readonly address: () => string;
  readonly tells: ListTells;
  readonly read: OpenPage["read"];
  /** Whether it asks for a password now. */
  readonly asksSignIn: () => Promise<boolean>;
  /** Whether the person's yes for lists on `site` still holds. */
  readonly agreed: (site: string) => Promise<boolean>;
  /** Presses what shows more of the list, as the guard lets it. */
  readonly press: (scope: MoreScope, expects: Watch["expects"]) => Promise<Pressed>;
  /** Whether the page shows a control that may show more, or nothing when it can't be read. */
  readonly hasMore: (stop: AbortSignal) => Promise<boolean | undefined>;
}

/** Whether a control that may show more stands there, read aside as no agent acts on it. */
async function showsControl(
  reader: Pick<PageReader, "aside">,
  stop: AbortSignal,
  failed: (error: unknown) => void,
): Promise<boolean | undefined> {
  const found = await orUnread(
    () => reader.aside((_tab, { tree }) => Promise.resolve(moreControls(tree).length > 0), stop),
    failed,
  );
  return found !== undefined && "value" in found ? found.value : undefined;
}

/** The list on `page`, read and pressed by the reader the page has. */
export const listTabOf = (
  page: WebContents,
  {
    readOnce,
    agreed,
    failed,
  }: Pick<ListTab, "agreed"> & {
    readonly readOnce: ReadsOnce;
    readonly failed: (error: unknown) => void;
  },
): ListTab => ({
  address: () => (page.isDestroyed() ? "" : page.getURL()),
  tells: listTellsOf(page),
  agreed,
  asksSignIn: () =>
    readOnce(page, (reader) =>
      unlessMoved(tellsOf(page), failed, (hears) => asksToSignIn(reader, hears)),
    ),
  read: (had) =>
    readOnce(page, (reader) =>
      unlessMoved(tellsOf(page), failed, (hears) => readList(reader, had, hears)),
    ),
  press: (scope, expects) => {
    const { ended, taken } = scope;
    const stop = AbortSignal.any([ended, ...(taken === undefined ? [] : [taken])]);
    return readOnce(page, (reader) =>
      pressesMore(reader, actsForMore(reader, scope), expects, { stop, failed }),
    );
  },
  hasMore: (stop) => readOnce(page, (reader) => showsControl(reader, stop, failed)),
});

/** What is asked of a list that goes on. */
export interface Asked {
  /** The addresses of the jobs the search has, whose rows are left out. */
  readonly had: ReadonlySet<string>;
  /** How many presses are left. */
  readonly most: number;
  /** Aborts as the person stops the look. */
  readonly stop: AbortSignal;
}

/** What the page shows next, or why nothing more of it is read. */
export type ListNext = ListRead | { readonly ends: ListGoesOn };

/** A list on the page the look read last, for as long as the tab is not the person's. */
export interface ListAhead {
  /** Reads the page as it stands once more. */
  readonly again: (ask: Omit<Asked, "most">) => Promise<ListNext>;
  /** Shows more of the list and reads what came. */
  readonly next: (ask: Asked) => Promise<ListNext>;
  /** Has `heard` told as the tab is the person's again or the page goes. */
  readonly onLeft: Watch["onLeft"];
  /** What stands after what was read, with nothing pressed. */
  readonly after: (ask: Omit<Asked, "most">) => Promise<"more" | "end">;
  readonly end: () => void;
}

/** Where the links of a page lead, those of the jobs the search has among them. */
export function linksIn({ page }: ListRead): ReadonlySet<string> {
  const links = new Set<string>();
  for (let link = 1, to = page.address(link); to !== undefined; to = page.address(++link))
    links.add(to);
  return links;
}

// Nobody knows what stands on a page that can't be read, so its list may go on.
const REFUSED = { signIn: "signIn", unreadable: "more", away: "away", cancelled: "more" } as const;
/** A read that failed, as one does while the page changes. */
const UNREADABLE = { refused: "unreadable" } as const;

/** A list in the tab it stays in. */
export interface Followed {
  /** Where the look read it. */
  readonly address: string;
  readonly watch: Watch;
  /** Whether that tab was opened for it just now, and loads it once more. */
  readonly opened: boolean;
  readonly pace?: Pace;
}
type Following = Followed & { readonly tab: ListTab };

type Reading = Omit<Asked, "most">;

/** Why the page at `now` is not read or pressed, or nothing when it may be. */
type WhyNot = (stop: AbortSignal, now?: string) => Promise<ListGoesOn | undefined>;

const standsFor = (watch: Watch) => ({ stands: () => watch.why() === undefined });

/** The checks a first read makes, for each read and press after it. */
function whyNotOf({ tab, address, watch, opened }: Following): WhyNot {
  const site = new URL(address).host;
  const stays = opened || tab.address() === address;
  return async (stop, now = tab.address()) => {
    if (stop.aborted) return "more";
    const left = watch.why() ?? (stays ? undefined : "away");
    if (left !== undefined) return left;
    if (refusalOf(now) !== undefined || !onConfirmedSite(now, [address])) return "away";
    // The press to read on asks for their yes again.
    return (await tab.agreed(site)) ? undefined : "more";
  };
}

/**
 * Waits until a tab opened for the list shows it again, and says why it is not read on when it does
 * not. Its own load is no move of the person's, and may end at another address of the site.
 */
function arrivesAt(following: Following, whyNot: WhyNot) {
  const { tab, address, watch, opened, pace } = following;
  let arrives = opened;
  if (!opened) watch.loaded();
  return async ({ had, stop }: Reading): Promise<ListGoesOn | undefined> => {
    if (!arrives) return undefined;
    const before = await whyNot(stop, address);
    if (before !== undefined) return before;
    const isNew = ({ page }: ListRead) => had.size === 0 || page.jobLinks(had).size > 0;
    const read = () => tab.read(had);
    const drawn = await readDrawn(read, standsFor(watch), { stop, isNew, ...pace });
    arrives = false;
    watch.loaded();
    if ("refused" in drawn) return watch.why() ?? REFUSED[drawn.refused];
    const after = await whyNot(stop, drawn.address);
    if (after !== undefined || isNew(drawn)) return after;
    return drawn.address === address ? "more" : "away";
  };
}

/** The reads of a list, each between the checks a first read makes. */
function checkedReads(following: Following) {
  const { tab, watch } = following;
  const whyNot = whyNotOf(following);
  const arrived = arrivesAt(following, whyNot);
  const reads = async ({ had, stop }: Reading): Promise<ListNext | typeof UNREADABLE> => {
    const before = await whyNot(stop);
    if (before !== undefined) return { ends: before };
    const read = await tab.read(had);
    const left = watch.why();
    if (left !== undefined) return { ends: left };
    if ("refused" in read) return read.refused === "signIn" ? { ends: "signIn" } : UNREADABLE;
    const after = await whyNot(stop, read.address);
    return after === undefined ? read : { ends: after };
  };
  const once = async (ask: Reading): Promise<ListNext> => {
    const ends = await arrived(ask);
    if (ends !== undefined) return { ends };
    const read = await reads(ask);
    return "refused" in read ? { ends: (await whyNot(ask.stop)) ?? "more" } : read;
  };
  /** Whether more may stand after what was read, which a page that can't be read leaves open. */
  const mayGoOn = async (ask: Reading) =>
    ((await arrived(ask)) ?? (await whyNot(ask.stop))) !== undefined ||
    (await tab.hasMore(ask.stop)) !== false;
  return { reads, once, mayGoOn };
}

/** The links of a page that are jobs, by those the search `had`, or all of them while it has none. */
const jobsIn = (read: ListRead, had: ReadonlySet<string>): ReadonlySet<string> =>
  had.size === 0 ? linksIn(read) : read.page.jobLinks(had);

/**
 * Reads what a press brought, once the page shows a job it did not show `before` and stays the same.
 * Until then it may say no more than that it loads.
 */
async function readsNew(
  { tab, watch, pace }: Following,
  reads: ReturnType<typeof checkedReads>["reads"],
  { ask, before }: { ask: Reading; before: ListRead },
): Promise<ListNext> {
  const { stop } = ask;
  let ends: ListGoesOn | undefined;
  const read = async (): Promise<PageRead> => {
    const next = await reads(ask);
    if (!("ends" in next)) return next;
    ends = next.ends;
    return UNREADABLE;
  };
  const hold = { stands: () => ends === undefined && watch.why() === undefined };
  const stood = linksIn(before);
  const isNew = (page: ListRead) => !jobsIn(page, ask.had).isSubsetOf(stood);
  const drawn = await readDrawn(read, hold, { stop, isNew, ...pace });
  if ("refused" in drawn) return { ends: watch.why() ?? ends ?? REFUSED[drawn.refused] };
  // Its jobs may have addresses unlike those before them, so a turn looks at any new link.
  if (!linksIn(drawn).isSubsetOf(stood)) return drawn;
  // A control that went or was switched off at the press that brought nothing is no end.
  if (drawn.address === before.address)
    return { ends: (await tab.hasMore(stop)) === true ? "byHand" : "more" };
  // A page of its own can show nothing but jobs from before, and the next one others.
  return jobsIn(drawn, ask.had).size > 0 ? drawn : { ends: "empty" };
}

/** Whether the app's press led to a page that asks for a password, whatever its address. */
const asksThere = ({ tab, watch, pace }: Following, stop: AbortSignal): Promise<boolean> =>
  leadsToSignIn(
    { asksSignIn: tab.asksSignIn, agentAtWork: false },
    { hold: standsFor(watch), stop, ...pace },
  );

/** Follows the list the look read, which `tab` shows, until its end. */
export function followsList(tab: ListTab, followed: Followed): ListAhead {
  const { address, watch } = followed;
  const following = { ...followed, tab };
  const { reads, once, mayGoOn } = checkedReads(following);
  /** Runs `step`, which a stop, a press of the person's or a tab that closes can cut off. */
  const unlessLeft = async <T>(
    stop: AbortSignal,
    step: () => Promise<T>,
  ): Promise<T | { ends: ListGoesOn }> => {
    try {
      return await step();
    } catch (error) {
      if (stop.aborted) return { ends: "more" };
      const left = watch.why();
      if (left === undefined) throw error;
      return { ends: left };
    }
  };
  const mayDrive = () => {
    if (watch.why() !== undefined) throw new PersonsTab();
  };
  const pressed = async (most: number, ask: Reading, before: ListRead): Promise<ListNext> => {
    const scope = { sites: [address], most, ended: ask.stop, mayDrive, taken: watch.signal };
    const came = await tab.press(scope, watch.expects);
    if (came === "acted") return readsNew(following, reads, { ask, before });
    return { ends: watch.why() ?? (came === "none" ? "end" : came) };
  };
  const next = async ({ most, ...ask }: Asked): Promise<ListNext> => {
    const before = await once(ask);
    if ("ends" in before) return before;
    try {
      const came = await pressed(most, ask, before);
      const isAway = "ends" in came && came.ends === "away" && watch.why() === undefined;
      return isAway && (await asksThere(following, ask.stop)) ? { ends: "signIn" } : came;
    } finally {
      watch.expects(undefined);
    }
  };
  return {
    again: (ask) => unlessLeft(ask.stop, () => once(ask)),
    next: (ask) => unlessLeft(ask.stop, () => next(ask)),
    after: async (ask) =>
      (await unlessLeft(ask.stop, () => mayGoOn(ask))) === false ? "end" : "more",
    onLeft: watch.onLeft,
    end: watch.end,
  };
}

/** How often a page is read until it stays the same, which a test sets. */
interface Pace {
  readonly wait: number;
  readonly most: number;
}
