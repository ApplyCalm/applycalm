// The X of each tab (shared/page-close.ts) and the plus after them: what keeps a page open, the
// question before a started form goes, and what the pane says when a page stays or no tab opens.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { TabState } from "../../shared/browser.ts";
import type { KeptTab, PageKept } from "../../shared/page-close.ts";
import { latestReads } from "../latest.ts";
import { tabWithPage } from "./tab-with-page.ts";

type Tab = TabState["tabs"][number];

/**
 * What a press came to: on an X, a question about a page, why it stays, or that it failed, on the
 * plus, that no more tabs fit or that none opened, and in a page, that its new tab found no room.
 */
interface Said {
  /** The tab pressed at, or the first one where all of them are meant. */
  readonly tab: number;
  readonly visit: number;
  readonly what: "asks" | "stays" | "failed" | "full" | "noRoom" | "noTab";
}

export type Trouble = PageKept | "failed" | "full" | "noRoom" | "noTab";

export interface PageClosing {
  readonly keptBy: (tab: number) => PageKept | undefined;
  /** Whether the pane asks before a started form goes. */
  readonly asks: boolean;
  /** Why the page the person pressed at is still there, or no tab opened. */
  readonly trouble: Trouble | undefined;
  readonly open: () => void;
  readonly close: (tab: Tab) => void;
  readonly answer: (yes: boolean) => void;
  readonly again: () => void;
  readonly dismiss: () => void;
}

/**
 * What the pane says of `said`. Why a page stays shows with that tab alone, as its words name buttons
 * of the bar, which act on the tab on show.
 */
export function troubleOf(
  said: Said | undefined,
  state: Pick<TabState, "tabs" | "shown" | "full"> | undefined,
  keptBy: (tab: number) => PageKept | undefined,
): Trouble | undefined {
  if (said?.what === "failed" || said?.what === "noTab") return said.what;
  if (said?.what === "full" || said?.what === "noRoom") return state?.full && said.what;
  const onShow = said?.what === "stays" && state?.tabs[state.shown]?.id === said.tab;
  return onShow ? keptBy(said.tab) : undefined;
}

/** Whether the first tab of `state` has a page, also one that failed or is on its way. */
export const firstHasPage = (state: TabState | undefined): boolean =>
  state !== undefined &&
  ((state.tabs[0]?.address ?? "") !== "" ||
    (state.shown === 0 && tabWithPage(state) !== undefined));

/**
 * Whether the page of `tab` is the last of `tabs`. The first tab is the agent's and stays empty, and
 * another empty one is there for a page the person opens next.
 */
export const isLastPage = (tabs: readonly Pick<Tab, "id" | "address">[], tab: number): boolean =>
  tabs.every(({ id, address }, at) => id === tab || (at === 0 && address === ""));

/** What keeps each of `tabs` open, read again at each change of a job and at a site's answer. */
function useKept(tabs: readonly Tab[], heard: (kept: readonly KeptTab[]) => void) {
  const [kept, setKept] = useState<readonly KeptTab[]>([]);
  const hears = useEffectEvent(heard);
  const [reads] = useState(() =>
    latestReads<readonly KeptTab[]>((now) => {
      setKept(now);
      hears(now);
    }),
  );
  const read = useCallback(() => reads.read(() => window.applycalm.getPagesKept()), [reads]);
  const shown = tabs.map(({ id }) => id).join(" ");
  useEffect(() => {
    if (shown === "") return undefined;
    // The main process asks again at the press, so one not read leaves the X on.
    const again = () => void read().catch(console.error);
    again();
    const stops = [window.applycalm.onJobChanged(again), window.applycalm.onPageAnswered(again)];
    return () => {
      for (const stop of stops) stop();
    };
  }, [read, shown]);
  return { kept, read };
}

/**
 * Whether `said` still tells of a tab here. A reason holds for the tab, whatever page it shows, and
 * ends with what keeps it. The rest is about one page, which the answer can tell of before the state of
 * the tabs does. No room for another tab lasts until one closes, and is said of these tabs alone.
 */
export function stands(said: Said, { tabs, full }: Pick<TabState, "tabs" | "full">): boolean {
  if (said.what === "noTab") return true;
  if (said.what === "full" || said.what === "noRoom")
    return full === true && tabs[0]?.id === said.tab;
  return tabs.some(
    ({ id, visit }) => id === said.tab && (said.what === "stays" || visit <= said.visit),
  );
}

interface TurnedAway {
  /** The first tab, which tells one application's tabs from another's. */
  readonly of: number | undefined;
  readonly times: number;
}

/** How often a press in a page of `state` found no room for its new tab. */
export const turnedAwayOf = (
  state: Pick<TabState, "tabs" | "turnedAway"> | undefined,
): TurnedAway => ({ of: state?.tabs[0]?.id, times: state?.turnedAway ?? 0 });

/**
 * What the pane says after `said` once such a press came between `before` and `now`. Other tabs tell
 * of none that was here, and a question stays until the person answers it.
 */
export function saidSince(
  said: Said | undefined,
  before: TurnedAway,
  now: TurnedAway,
): Said | undefined {
  const came = before.of === now.of && now.times > before.times;
  if (now.of === undefined || !came || said?.what === "asks") return said;
  return { tab: now.of, visit: 0, what: "noRoom" };
}

/** What the last press came to. One in a page of `state` that found no room for its tab sets it too. */
function useSaid(state: TabState | undefined) {
  const [said, setSaid] = useState<Said>();
  const now = turnedAwayOf(state);
  const [seen, setSeen] = useState(now);
  const since = saidSince(said, seen, now);
  if (seen.of !== now.of || seen.times !== now.times) {
    setSeen(now);
    setSaid(since);
  }
  return [since, setSaid] as const;
}

const browserPane = () => document.querySelector("[data-part=browser]");
const toAddress = () => browserPane()?.querySelector("input")?.focus();

/** Whether the person is still in the browser, or nowhere since their button went. */
const stillThere = (): boolean =>
  document.activeElement === document.body ||
  browserPane()?.contains(document.activeElement) === true;

/** The X that had the focus goes with the page, and the next step is another address, or `next`. */
function onClosed(next: (() => void) | undefined): void {
  if (stillThere()) toAddress();
  next?.();
}

/**
 * A new tab's next step is its address, unless the person left the place `from` they pressed at. The
 * plus stays, unlike an X, so they can have gone to another button of the bar.
 */
function onOpened(from: Element | null): void {
  if ([from, document.body].includes(document.activeElement)) toAddress();
}

interface Hears {
  /** Runs once the person closed the last page. */
  readonly onLast: (() => void) | undefined;
  /** Runs once a tab opened or closed, as the browser answers again. */
  readonly onAnswer: () => void;
}

/** Opens an empty tab and goes to its address, or gives why none opened. */
async function opensTab({
  onAnswer,
}: Pick<Hears, "onAnswer">): Promise<"full" | "noTab" | undefined> {
  const from = document.activeElement;
  try {
    if (!(await window.applycalm.newTab())) return "full";
    onAnswer();
    onOpened(from);
    return undefined;
  } catch (error) {
    console.error(error);
    return "noTab";
  }
}

/** Runs one press at a time, and none that comes while one is on its way. */
function useOnce() {
  const busy = useRef(false);
  return async (run: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    await run().finally(() => {
      busy.current = false;
    });
  };
}

/** The close of the pages in the tabs of `state`. */
export function usePageClosing(state: TabState | undefined, hears: Hears): PageClosing {
  const tabs = state?.tabs ?? [];
  const [said, setSaid] = useSaid(state);
  const { kept, read } = useKept(tabs, (now) => {
    if (said?.what === "stays" && !now.some(({ tab }) => tab === said.tab)) setSaid(undefined);
  });
  if (said !== undefined && !stands(said, state ?? { tabs })) setSaid(undefined);
  const now = useRef(state);
  useEffect(() => {
    now.current = state;
  });
  const once = useOnce();
  const press = ({ id: tab, visit }: Tab, yesTo: number | null) =>
    once(async () => {
      setSaid(undefined);
      const among = now.current?.tabs[0]?.id;
      const last = isLastPage(now.current?.tabs ?? [], tab);
      try {
        const closed = await window.applycalm.closePage({ tab, yesTo });
        hears.onAnswer();
        if (closed === "moved") return;
        if (closed === "closed") {
          if (now.current?.tabs[0]?.id === among) onClosed(last ? hears.onLast : undefined);
          return;
        }
        // What the pane says then, and its Reload, are about the tab on show.
        const at = now.current?.tabs.findIndex(({ id }) => id === tab) ?? -1;
        if (at >= 0 && at !== now.current?.shown) await window.applycalm.showTab(at);
        if (typeof closed === "object") return setSaid({ tab, visit: closed.asks, what: "asks" });
        setSaid({ tab, visit, what: "stays" });
        await read();
      } catch (error) {
        console.error(error);
        setSaid({ tab, visit, what: "failed" });
      }
    });
  const open = () =>
    once(async () => {
      setSaid(undefined);
      const what = await opensTab(hears);
      if (what !== undefined) setSaid({ tab: tabs[0]?.id ?? 0, visit: 0, what });
    });
  const keptBy = (tab: number) => kept.find((one) => one.tab === tab)?.why;
  const about = tabs.find(({ id }) => id === said?.tab);
  return {
    keptBy,
    asks: said?.what === "asks",
    trouble: troubleOf(said, state, keptBy),
    close: (tab) => void press(tab, null),
    answer: (yes) => {
      setSaid(undefined);
      if (yes && about !== undefined && said !== undefined) void press(about, said.visit);
    },
    open: () => void open(),
    again: () => {
      if (said?.what === "noTab") void open();
      else if (about !== undefined) void press(about, null);
    },
    dismiss: () => setSaid(undefined),
  };
}
