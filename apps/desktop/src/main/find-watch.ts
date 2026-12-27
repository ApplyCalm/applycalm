// The person's hold on the tab of a list (ARCHITECTURE §6.6). It begins with their press on Find jobs
// here, and their next press in the page, or a move that is not the app's, ends the reading.
import type { WebContents } from "electron";
import { type Move, type Tells, tellsOf } from "./find-hold.ts";

/** What the tab of a list tells, its end among it. */
export interface ListTells extends Tells {
  readonly closes: (heard: () => void) => () => void;
}

export const listTellsOf = (page: WebContents): ListTells => ({
  ...tellsOf(page),
  closes: (heard) => {
    page.once("destroyed", heard);
    return () => page.off("destroyed", heard);
  },
});

/** The person's hold on the tab: it is theirs again at their first press in it. */
export interface Watch {
  /** Why nothing more is read there, or nothing while all stands as it was. */
  readonly why: () => "taken" | "away" | undefined;
  /** Aborts at that moment. */
  readonly signal: AbortSignal;
  /** Has `heard`, and no other, told of it at that moment, or now when that has been. */
  readonly onLeft: (heard: (why: "taken" | "away") => void) => void;
  /** Counts what the page does until it is called with none as come of the app's own press. */
  readonly expects: (press: { readonly opens: string | undefined } | undefined) => void;
  /** The list has been read there, so any later move that is not the app's leads away from it. */
  readonly loaded: () => void;
  readonly end: () => void;
}

const inFull = (url: string): string => URL.parse(url)?.href ?? url;

/**
 * Watches a tab for the person's presses and for any move that is not the app's. Until it is
 * `loaded`, a site may send the page at `address` on to another one, which is that page still.
 */
export function watchOf(tells: ListTells, address: string): Watch {
  const left = new AbortController();
  let why: "taken" | "away" | undefined;
  let press: { readonly opens: string | undefined } | undefined = { opens: address };
  let hears: ((why: "taken" | "away") => void) | undefined;
  const leaves = (for_: "taken" | "away") => {
    if (why !== undefined) return;
    why = for_;
    left.abort();
    hears?.(for_);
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
  const expects: Watch["expects"] = (next) => {
    press = next;
  };
  return {
    why: () => why ?? (tells.gone() ? "away" : undefined),
    signal: left.signal,
    onLeft: (heard) => {
      hears = heard;
      if (why !== undefined) heard(why);
    },
    expects,
    loaded: () => expects(undefined),
    end: () => {
      // A tab that closed takes its listeners along, and throws on a call.
      if (!tells.gone()) for (const end of ends) end();
    },
  };
}

/** Runs `step`, and lets go of `watch` when that fails or comes to something else than `kept`. */
export async function watched<T>(
  watch: Pick<Watch, "end">,
  step: () => Promise<T>,
  kept: (came: T) => boolean = () => true,
): Promise<T> {
  let goesOn = false;
  try {
    const came = await step();
    goesOn = kept(came);
    return came;
  } finally {
    if (!goesOn) watch.end();
  }
}
