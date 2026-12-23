// Find on page: Chromium's own find over a tab's page, as T3 Code's preview runs it (Manager.ts).
// A search sends the page no input, so it is no press of the person's and takes no tab.
import type { Result, WebContents } from "electron";
import { agentActing } from "./presses.ts";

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
  /** Ends the search. Words asked for later start a new one. */
  readonly stop: () => void;
}

const NONE: PageFound = { at: 0, of: 0 };

/**
 * Finds words on `page`, and gives `onFound` what the newest ask found. A page has one finder for
 * its whole life, as a second one's search could be ended by the first one's late stop.
 */
export function findOn(page: WebContents, onFound: (found: PageFound) => void): PageFinder {
  let waiting: PageAsk | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: number | undefined;
  let marked = false;
  let last = NONE;
  const found = (_event: unknown, result: Result) => {
    if (request === undefined || result.requestId !== request) return;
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
    // A match takes the focus off the page's field and scrolls the page, which would spoil an act,
    // also between two of its inputs.
    if (agentActing()) {
      timer = setTimeout(run, WAIT_MS);
      return;
    }
    const { text, forward, fresh } = waiting;
    waiting = undefined;
    if (text !== "") {
      // Electron's `findNext` begins a new search, and does not mean the next match.
      if (fresh) last = NONE;
      request = page.findInPage(text, { forward, findNext: fresh });
      marked = true;
    } else if (marked) {
      marked = false;
      page.stopFindInPage("clearSelection");
    }
  };
  const look = (ask: PageAsk) => {
    // A step asked for while new words wait still has to begin their search.
    waiting = { ...ask, fresh: ask.fresh || waiting?.fresh === true };
    // What an earlier search still finds is no answer to new words, nor to none.
    if (waiting.fresh) request = undefined;
    if (timer === undefined) run();
  };
  page.on("found-in-page", found);
  return {
    look,
    stop: () => look({ text: "", forward: true, fresh: true }),
  };
}
