// The X of each tab (shared/page-close.ts): what keeps its page open, the question before a started
// form goes, and what the pane says when the page stays.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { TabState } from "../../shared/browser.ts";
import type { KeptTab, PageKept } from "../../shared/page-close.ts";
import { latestReads } from "../latest.ts";
import { tabWithPage } from "./tab-with-page.ts";

type Tab = TabState["tabs"][number];

/** What a press on an X came to: a question about a page, why it stays, or that it failed. */
interface Said {
  readonly tab: number;
  readonly visit: number;
  readonly what: "asks" | "stays" | "failed";
}

export interface PageClosing {
  readonly keptBy: (tab: number) => PageKept | undefined;
  /** Whether the pane asks before a started form goes. */
  readonly asks: boolean;
  /** Why the page the person pressed at is still there. */
  readonly trouble: PageKept | "failed" | undefined;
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
  state: Pick<TabState, "tabs" | "shown"> | undefined,
  keptBy: (tab: number) => PageKept | undefined,
): PageKept | "failed" | undefined {
  if (said?.what === "failed") return "failed";
  const onShow = said?.what === "stays" && state?.tabs[state.shown]?.id === said.tab;
  return onShow ? keptBy(said.tab) : undefined;
}

/** Whether the first tab of `state` has a page, also one that failed or is on its way. */
export const firstHasPage = (state: TabState | undefined): boolean =>
  state !== undefined &&
  ((state.tabs[0]?.address ?? "") !== "" ||
    (state.shown === 0 && tabWithPage(state) !== undefined));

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
 * the tabs does.
 */
export const stands = (said: Said, tabs: readonly Tab[]): boolean =>
  tabs.some(({ id, visit }) => id === said.tab && (said.what === "stays" || visit <= said.visit));

/** Gives the keys to the browser's address, unless the person is somewhere else by now. */
function toAddress() {
  const pane = document.querySelector("[data-part=browser]");
  const { activeElement } = document;
  if (activeElement === document.body || pane?.contains(activeElement) === true)
    pane?.querySelector("input")?.focus();
}

/** The close of the pages in the tabs of `state`. */
export function usePageClosing(state: TabState | undefined): PageClosing {
  const tabs = state?.tabs ?? [];
  const [said, setSaid] = useState<Said>();
  const { kept, read } = useKept(tabs, (now) => {
    if (said?.what === "stays" && !now.some(({ tab }) => tab === said.tab)) setSaid(undefined);
  });
  if (said !== undefined && !stands(said, tabs)) setSaid(undefined);
  const now = useRef(state);
  useEffect(() => {
    now.current = state;
  });
  const busy = useRef(false);
  const press = async ({ id: tab, visit }: Tab, yesTo: number | null) => {
    if (busy.current) return;
    busy.current = true;
    setSaid(undefined);
    const among = now.current?.tabs[0]?.id;
    try {
      const closed = await window.applycalm.closePage({ tab, yesTo });
      if (closed === "moved") return;
      if (closed === "closed") {
        // The X that had the focus goes with the page, and the next step is another address.
        if (now.current?.tabs[0]?.id === among) toAddress();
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
    } finally {
      busy.current = false;
    }
  };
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
    again: () => {
      if (about !== undefined) void press(about, null);
    },
    dismiss: () => setSaid(undefined),
  };
}
