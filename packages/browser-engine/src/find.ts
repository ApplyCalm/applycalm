// Find on page: Chromium's own find over a tab's page, as T3 Code's preview runs it (Manager.ts).
// A search sends the page no input, so it is no press of the person's and takes no tab.
import type { Result, WebContents } from "electron";
import { agentActing } from "./presses.ts";

/** How often a search that waits looks whether it can start. */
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

const sized = new WeakSet<WebContents>();

/** Notes that the view of `page` has a size, so a search can find words on it. */
export const markSized = (page: WebContents): void => void sized.add(page);

/**
 * Finds words on `page`, and gives `onFound` what the newest ask found. A page has one finder for
 * its whole life, as a second one's search could be ended by the first one's late stop.
 */
export function findOn(page: WebContents, onFound: (found: PageFound) => void): PageFinder {
  // The asks that wait, in order: new words first when there are any, then each step.
  let waiting: PageAsk[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The requests of the words in hand, from the first to the newest.
  let first: number | undefined;
  let newest: number | undefined;
  let marked = false;
  let last = NONE;
  const found = (_event: unknown, result: Result) => {
    if (first === undefined || result.requestId < first) return;
    // Chromium gives -1 for what an update leaves as it was.
    last = {
      at: result.activeMatchOrdinal < 0 ? last.at : result.activeMatchOrdinal,
      of: result.matches < 0 ? last.of : result.matches,
    };
    if (result.finalUpdate && result.requestId === newest) onFound(last);
  };
  const search = ({ text, forward, fresh }: PageAsk) => {
    if (text !== "") {
      // Electron's `findNext` begins a new search, and does not mean the next match.
      if (fresh) last = NONE;
      newest = page.findInPage(text, { forward, findNext: fresh });
      first ??= newest;
      marked = true;
    } else if (marked) {
      marked = false;
      page.stopFindInPage("clearSelection");
    }
  };
  const run = () => {
    timer = undefined;
    if (waiting.length === 0 || page.isDestroyed()) return;
    // A match takes the focus off the page's field and scrolls the page, which would spoil an act,
    // also between two of its inputs. On a page with no size yet, Chromium finds nothing and never
    // looks again.
    if (agentActing(page) || !sized.has(page)) {
      timer = setTimeout(run, WAIT_MS);
      return;
    }
    const asks = waiting;
    waiting = [];
    asks.forEach(search);
  };
  const look = (ask: PageAsk) => {
    // What an earlier search still finds is no answer to new words, nor to none.
    if (ask.fresh) [waiting, first, newest] = [[], undefined, undefined];
    waiting.push(ask);
    if (timer === undefined) run();
  };
  page.on("found-in-page", found);
  return {
    look,
    stop: () => look({ text: "", forward: true, fresh: true }),
  };
}
