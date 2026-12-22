// Find on page: Chromium's own find over a tab's page, as T3 Code's preview runs it (Manager.ts).
// A search sends the page no input, so it is no press of the person's and takes no tab.
import type { Result, WebContents } from "electron";
import { agentActsOn } from "./presses.ts";

/** How often a search that waits for an act of the agent's looks whether the act has ended. */
const WAIT_MS = 50;

/** What a search found: the match in hand, counted from 1 and 0 with none, of how many. */
export interface PageFound {
  readonly at: number;
  readonly of: number;
}

export interface PageAsk {
  /** The words to look for. None ends the search and takes its marks off the page. */
  readonly text: string;
  readonly forward: boolean;
  /** Whether the words are new, so the search starts again. Otherwise it goes one match on. */
  readonly fresh: boolean;
}

export interface PageFinder {
  readonly look: (ask: PageAsk) => void;
  /** Ends the search and hears nothing more of the page. */
  readonly stop: () => void;
}

const NONE: PageFound = { at: 0, of: 0 };

/** Finds words on `page`, and gives `onFound` what the newest ask found. */
export function findOn(page: WebContents, onFound: (found: PageFound) => void): PageFinder {
  let waiting: PageAsk | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: number | undefined;
  let last = NONE;
  const found = (_event: unknown, result: Result) => {
    if (result.requestId !== request) return;
    // Chromium gives -1 for what an update leaves as it was.
    last = {
      at: result.activeMatchOrdinal < 0 ? last.at : result.activeMatchOrdinal,
      of: result.matches < 0 ? last.of : result.matches,
    };
    if (result.finalUpdate) onFound(last);
  };
  const run = () => {
    timer = undefined;
    if (waiting === undefined || page.isDestroyed()) return;
    // A match takes the focus off the page's field and scrolls the page, which would spoil an act.
    if (agentActsOn(page)) {
      timer = setTimeout(run, WAIT_MS);
      return;
    }
    const { text, forward, fresh } = waiting;
    waiting = undefined;
    if (text !== "") {
      // Electron's `findNext` begins a new search, and does not mean the next match.
      if (fresh) last = NONE;
      request = page.findInPage(text, { forward, findNext: fresh });
    } else if (request !== undefined) {
      request = undefined;
      page.stopFindInPage("clearSelection");
    }
  };
  const look = (ask: PageAsk) => {
    // A step asked for while new words wait still has to begin their search.
    waiting = { ...ask, fresh: ask.fresh || waiting?.fresh === true };
    if (timer === undefined) run();
  };
  page.on("found-in-page", found);
  return {
    look,
    stop: () => {
      page.off("found-in-page", found);
      look({ text: "", forward: true, fresh: true });
    },
  };
}
