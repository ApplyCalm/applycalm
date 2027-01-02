// The hold on a page Read its jobs opened (ARCHITECTURE §6.6), so what is read is that page and never
// one the person went to meanwhile. It is bound to the tab and to the document it shows.
import {
  agentPresses,
  type Heard,
  PRESS_COUNTS_MS,
  pressesIn,
  type Seen,
} from "@applycalm/browser-engine/presses";
import type { Input, WebContents, WebContentsDidStartNavigationEventParams } from "electron";
import { noUse } from "./page-keys.ts";

export interface PageHold {
  /** Whether the tab on show still shows that page. */
  readonly stands: () => boolean;
  readonly end: () => void;
}

/** A move of the tab's main frame, as it starts. */
export interface Move {
  readonly url: string;
  /** Whether the document stays, as when a site notes a filter in its address. */
  readonly sameDocument: boolean;
  /** Whether the page itself began it, and not the browser bar. */
  readonly byPage: boolean;
}

/** What a tab tells of the page it shows. Each gives the way to hear no more. */
export interface Tells {
  readonly moves: (heard: (move: Move) => void) => () => void;
  readonly presses: (heard: () => void) => () => void;
  readonly gone: () => boolean;
}

/**
 * What `page` tells of its moves and of the person's presses in it. A copy or its like
 * (`noUse`) is none.
 */
export const tellsOf = (page: WebContents): Tells => ({
  moves: (heard) => {
    const starts = (details: WebContentsDidStartNavigationEventParams) => {
      const { url, isMainFrame, isSameDocument: sameDocument, initiator } = details;
      if (isMainFrame) heard({ url, sameDocument, byPage: Boolean(initiator) });
    };
    page.on("did-start-navigation", starts);
    return () => page.off("did-start-navigation", starts);
  },
  presses: (heard) => {
    const input = (event: Heard, seen: Seen) => {
      if (!agentPresses(page) && pressesIn(event, seen)) heard();
    };
    const key = (event: Heard, pressed: Input) => {
      if (!noUse(pressed, process.platform)) input(event, pressed);
    };
    page.on("before-mouse-event", input).on("before-input-event", key);
    return () => page.off("before-mouse-event", input).off("before-input-event", key);
  },
  gone: () => page.isDestroyed(),
});

/** `url` in full, as a typed address and the one that opens differ in how they are written. */
const inFull = (url: string): string => URL.parse(url)?.href ?? url;

interface Held {
  /** The address the app opened. */
  readonly address: string;
  readonly tells: Tells;
  /** Whether the tab it was opened in is the one on show. */
  readonly onShow: () => boolean;
  readonly now?: () => number;
}

/**
 * Holds the page at `address` from its load on. While it first loads, a site may send it on to
 * another address, which is that page still. A move after a press of the person's, one from the
 * browser bar, and any after the load has ended (`loaded`) lead to another page.
 */
export function holdOf({ address, tells, onShow, now = Date.now }: Held) {
  let [stays, loading, pressed] = [true, true, Number.NEGATIVE_INFINITY];
  const leads = ({ url, sameDocument, byPage }: Move): boolean => {
    if (now() - pressed < PRESS_COUNTS_MS) return true;
    if (sameDocument) return false;
    return !loading || (!byPage && inFull(url) !== inFull(address));
  };
  const ends = [
    tells.moves((move) => {
      if (leads(move)) stays = false;
    }),
    tells.presses(() => {
      pressed = now();
    }),
  ];
  return {
    stands: () => stays && !tells.gone() && onShow(),
    end: () => {
      stays = false;
      // A tab that closed takes its listeners along, and throws on a call.
      if (!tells.gone()) for (const end of ends) end();
    },
    loaded: () => {
      loading = false;
    },
  };
}
