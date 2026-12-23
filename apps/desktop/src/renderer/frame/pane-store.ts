// The panes' widths and the sidebar's place, kept in the page's storage as T3 Code keeps them
// (chat_thread_sidebar_width, chat_thread_sidebar_open), so the next start finds them as left.
import { useState, useSyncExternalStore } from "react";
import {
  agentWidth,
  keptFolded,
  keptOpen,
  keptWidth,
  SIDEBAR,
  sidebarMax,
  sidebarWidth,
} from "./pane-widths.ts";

const SIDEBAR_WIDTH = "applycalm.sidebar.width";
const SIDEBAR_OPEN = "applycalm.sidebar.open";
const AGENT_WIDTH = "applycalm.agent.width";
const SETTLED_OPEN = "applycalm.sidebar.settled";
const SEARCHES_FOLDED = "applycalm.sidebar.searches";

const watchWindow = (change: () => void) => {
  addEventListener("resize", change);
  return () => removeEventListener("resize", change);
};

/** The window's width, which sets how far each pane may go. */
export const useWindowWidth = (): number => useSyncExternalStore(watchWindow, () => innerWidth);

/** A width the person chose, kept for the next start, or none until they choose one. */
function useKeptWidth(key: string) {
  const [kept, setKept] = useState(() => keptWidth(localStorage.getItem(key)));
  const keep = (width: number) => {
    localStorage.setItem(key, JSON.stringify(width));
    setKept(width);
  };
  const forget = () => {
    localStorage.removeItem(key);
    setKept(undefined);
  };
  return { kept, keep, forget };
}

export interface SidebarLayout {
  readonly width: number;
  readonly min: number;
  readonly max: number;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly keep: (width: number) => void;
  /** Back to 248, as T3 Code's double-click on the edge. */
  readonly reset: () => void;
}

export function useSidebarLayout(): SidebarLayout {
  const window = useWindowWidth();
  const { kept, keep, forget } = useKeptWidth(SIDEBAR_WIDTH);
  const [open, setOpenNow] = useState(() => keptOpen(localStorage.getItem(SIDEBAR_OPEN)));
  const setOpen = (next: boolean) => {
    localStorage.setItem(SIDEBAR_OPEN, JSON.stringify(next));
    setOpenNow(next);
  };
  const width = sidebarWidth(kept, window);
  return { width, min: SIDEBAR.min, max: sidebarMax(window), open, setOpen, keep, reset: forget };
}

/** Whether Settled shows its rows. It starts folded, as T3 Code's does. */
export function useSettledOpen(): readonly [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => localStorage.getItem(SETTLED_OPEN) === "true");
  const keep = (next: boolean) => {
    localStorage.setItem(SETTLED_OPEN, JSON.stringify(next));
    setOpen(next);
  };
  return [open, keep];
}

/** The job searches folded in Working on. They start open, as T3 Code's projects do. */
export function useFoldedSearches(): {
  readonly folded: ReadonlySet<string>;
  readonly fold: (id: string, open: boolean) => void;
} {
  const [folded, setFolded] = useState(
    () => new Set(keptFolded(localStorage.getItem(SEARCHES_FOLDED))),
  );
  const fold = (id: string, open: boolean) => {
    const next = new Set(folded);
    if (open) next.delete(id);
    else next.add(id);
    localStorage.setItem(SEARCHES_FOLDED, JSON.stringify([...next]));
    setFolded(next);
  };
  return { folded, fold };
}

export interface AgentLayout {
  /** The agent pane's width in a row this wide. */
  readonly widthIn: (row: number) => number;
  readonly keep: (width: number) => void;
}

export function useAgentLayout(): AgentLayout {
  const window = useWindowWidth();
  const { kept, keep } = useKeptWidth(AGENT_WIDTH);
  return { widthIn: (row) => agentWidth(kept, row, window), keep };
}
