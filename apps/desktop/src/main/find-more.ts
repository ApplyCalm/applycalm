// Showing more of a list ApplyCalm reads, page after page, until the person takes the tab or the
// list ends (ARCHITECTURE §6.6). Each press goes through the guard's one way to do it (§4.4).
import type { Act } from "@applycalm/browser-engine/guard/act";
import { moreControls } from "@applycalm/browser-engine/more-controls";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { actsForMore, type MoreResult, type MoreScope } from "@applycalm/browser-engine/show-more";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { ListGoesOn } from "@applycalm/core/look-more";
import type { WebContents } from "electron";
import { type Move, type Tells, tellsOf } from "./find-hold.ts";
import { readDrawn } from "./find-open.ts";
import { type ListRead, type OpenPage, type PageRead, readList, refusalOf } from "./find-page.ts";
import type { ReadsOnce } from "./job-readers.ts";

/** What a press on the page's way on came to. `none`: it shows none that ApplyCalm may press. */
export type Pressed = "acted" | "none" | Exclude<ListGoesOn, "end">;

/** What the tab of a list tells, its end among it. */
export interface ListTells extends Tells {
  readonly closes: (heard: () => void) => () => void;
}

/** The person's hold on the tab: it is theirs again at their first press in it. */
export interface Watch {
  /** Why nothing more is read there, or nothing while all stands as it was. */
  readonly why: () => "taken" | "away" | undefined;
  /** Aborts at that moment. */
  readonly signal: AbortSignal;
  /** Has `heard` told of it at that moment. */
  readonly onLeft: (heard: (why: "taken" | "away") => void) => void;
  /** Counts what the page does until it is called with none as come of the app's own press. */
  readonly expects: (press: { readonly opens: string | undefined } | undefined) => void;
  readonly end: () => void;
}

const inFull = (url: string): string => URL.parse(url)?.href ?? url;

/** Watches a tab for the person's presses and for any move that is not the app's. */
export function watchOf(tells: ListTells): Watch {
  const left = new AbortController();
  let why: "taken" | "away" | undefined;
  let press: { readonly opens: string | undefined } | undefined;
  const listeners: ((why: "taken" | "away") => void)[] = [];
  const leaves = (for_: "taken" | "away") => {
    if (why !== undefined) return;
    why = for_;
    left.abort();
    for (const heard of listeners) heard(for_);
  };
  /** Whether the app's press led there. A move of the browser bar's has the link's own address. */
  const isOurs = ({ url, byPage }: Move): boolean => {
    if (press === undefined) return false;
    return byPage || (press.opens !== undefined && inFull(press.opens) === inFull(url));
  };
  const ends = [
    tells.moves((move) => {
      // A site may note what it shows in the address of a page that stays.
      if (!move.sameDocument && !isOurs(move)) leaves("away");
    }),
    tells.presses(() => leaves("taken")),
    tells.closes(() => leaves("away")),
  ];
  return {
    why: () => why ?? (tells.gone() ? "away" : undefined),
    signal: left.signal,
    onLeft: (heard) => {
      listeners.push(heard);
    },
    expects: (next) => {
      press = next;
    },
    end: () => {
      // A tab that closed takes its listeners along, and throws on a call.
      if (!tells.gone()) for (const end of ends) end();
    },
  };
}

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

/** Presses the first control of the page that the guard lets it, of those that may show more. */
export async function pressesMore(
  reader: Pick<PageReader, "snapshot" | "links">,
  act: (act: Act) => Promise<MoreResult>,
  expects: Watch["expects"],
): Promise<Pressed> {
  const seen = await reader.snapshot();
  if (!("read" in seen)) return "away";
  const links = reader.links();
  let byHand = false;
  for (const { ref, sure } of moreControls(seen.read.tree)) {
    expects({ opens: links.get(ref) });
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
  /** Whether the person's yes for lists on `site` still holds. */
  readonly agreed: (site: string) => Promise<boolean>;
  /** Presses what shows more of the list, as the guard lets it. */
  readonly press: (scope: MoreScope, expects: Watch["expects"]) => Promise<Pressed>;
  /** Whether the page shows a control that may show more. */
  readonly hasMore: () => Promise<boolean>;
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
  tells: {
    ...tellsOf(page),
    closes: (heard) => {
      page.once("destroyed", heard);
      return () => page.off("destroyed", heard);
    },
  },
  agreed,
  read: (had) => readOnce(page, (reader) => readList(reader, had, failed)),
  press: (scope, expects) =>
    readOnce(page, (reader) => pressesMore(reader, actsForMore(reader, scope), expects)),
  hasMore: () =>
    readOnce(page, async (reader) => {
      const seen = await reader.snapshot();
      return "read" in seen && moreControls(seen.read.tree).length > 0;
    }),
});

/** What is asked of a list that goes on. */
export interface Asked {
  /** The addresses of the jobs the search has, whose rows are left out. */
  readonly had: ReadonlySet<string>;
  /** How many presses are left. */
  readonly most: number;
}

/** What the page shows next, or why nothing more of it is read. */
export type ListNext = ListRead | { readonly ends: ListGoesOn };

/** A list on the page the look read last, for as long as the tab is not the person's. */
export interface ListAhead {
  /** Reads the page as it stands once more. */
  readonly again: (ask: Pick<Asked, "had">) => Promise<ListNext>;
  /** Shows more of the list and reads what came. */
  readonly next: (ask: Asked) => Promise<ListNext>;
  /** Has `heard` told as the tab is the person's again or the page goes. */
  readonly onLeft: Watch["onLeft"];
  /** What stands after what was read, with nothing pressed. */
  readonly after: () => Promise<"more" | "end">;
  readonly end: () => void;
}

const isSame = (one: ListRead, other: ListRead): boolean =>
  one.address === other.address && one.page.text === other.page.text;

const REFUSED = { signIn: "signIn", unreadable: "away", away: "away", cancelled: "more" } as const;
/** A read that failed, as one does while the page changes. */
const UNREADABLE = { refused: "unreadable" } as const;

interface Following {
  readonly tab: ListTab;
  readonly address: string;
  readonly stop: AbortSignal;
  readonly watch: Watch;
}

/** The reads of a list, each between the checks a first read makes. */
function checkedReads({ tab, address, stop, watch }: Following) {
  const site = new URL(address).host;
  const stays = tab.address() === address;
  /** Why the page at `now` is not read or pressed. */
  const whyNot = async (now = tab.address()): Promise<ListGoesOn | undefined> => {
    if (stop.aborted) return "more";
    const left = watch.why() ?? (stays ? undefined : "away");
    if (left !== undefined) return left;
    if (refusalOf(now) !== undefined || new URL(now).host !== site) return "away";
    // The press to read on asks for their yes again.
    return (await tab.agreed(site)) ? undefined : "more";
  };
  const reads = async (had: ReadonlySet<string>): Promise<ListNext | typeof UNREADABLE> => {
    const before = await whyNot();
    if (before !== undefined) return { ends: before };
    const read = await tab.read(had);
    const left = watch.why();
    if (left !== undefined) return { ends: left };
    if ("refused" in read) return read.refused === "signIn" ? { ends: "signIn" } : UNREADABLE;
    const after = await whyNot(read.address);
    return after === undefined ? read : { ends: after };
  };
  const once = async (had: ReadonlySet<string>): Promise<ListNext> => {
    const read = await reads(had);
    return "refused" in read ? { ends: "away" } : read;
  };
  return { whyNot, reads, once };
}

/** Reads what a press brought, once it differs from what stood `before` and stays the same. */
async function readsNew(
  { tab, stop, watch }: Following,
  reads: ReturnType<typeof checkedReads>["reads"],
  { had, before, pace }: { had: ReadonlySet<string>; before: ListRead; pace: Pace | undefined },
): Promise<ListNext> {
  let ends: ListGoesOn | undefined;
  const read = async (): Promise<PageRead> => {
    const next = await reads(had);
    if (!("ends" in next)) return next;
    ends = next.ends;
    return UNREADABLE;
  };
  const hold = { stands: () => ends === undefined && watch.why() === undefined };
  const isNew = (page: ListRead) => !isSame(page, before);
  const drawn = await readDrawn(read, hold, { stop, isNew, ...pace });
  if ("refused" in drawn) return { ends: watch.why() ?? ends ?? REFUSED[drawn.refused] };
  if (isNew(drawn)) return drawn;
  return { ends: (await tab.hasMore()) ? "byHand" : "end" };
}

/** Follows the list on the page at `address`, which `tab` shows, until `stop` aborts. */
export function followsList(
  tab: ListTab,
  { address, stop, pace }: { address: string; stop: AbortSignal; pace?: Pace },
): ListAhead {
  const watch = watchOf(tab.tells);
  const following = { tab, address, stop, watch };
  const { whyNot, reads, once } = checkedReads(following);
  /** Runs `step`, which a stop, a press of the person's or a tab that closes can cut off. */
  const unlessLeft = async <T>(step: () => Promise<T>): Promise<T | { ends: ListGoesOn }> => {
    try {
      return await step();
    } catch (error) {
      if (stop.aborted) return { ends: "more" };
      const left = watch.why();
      if (left === undefined) throw error;
      return { ends: left };
    } finally {
      watch.expects(undefined);
    }
  };
  const mayDrive = () => {
    if (watch.why() !== undefined) throw new PersonsTab();
  };
  const next = async ({ had, most }: Asked): Promise<ListNext> => {
    const before = await once(had);
    if ("ends" in before) return before;
    const scope = { sites: [address], most, ended: stop, mayDrive, taken: watch.signal };
    const pressed = await tab.press(scope, watch.expects);
    if (pressed === "acted") return readsNew(following, reads, { had, before, pace });
    return { ends: watch.why() ?? (pressed === "none" ? "end" : pressed) };
  };
  const mayGoOn = async () => (await whyNot()) !== undefined || tab.hasMore();
  return {
    again: ({ had }) => unlessLeft(() => once(had)),
    next: (ask) => unlessLeft(() => next(ask)),
    after: async () => ((await unlessLeft(mayGoOn)) === false ? "end" : "more"),
    onLeft: watch.onLeft,
    end: watch.end,
  };
}

/** How often a page is read until it stays the same, which a test sets. */
interface Pace {
  readonly wait: number;
  readonly most: number;
}
