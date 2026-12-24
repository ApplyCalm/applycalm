// The pointing under way at a field of the tab's page: how it begins, what it is at and how it
// ends. From the press that asks for it to its end the page hears nothing of the person's mouse or
// their plain keys, and no press of theirs counts for a form the page sends (ARCHITECTURE §4.2).
import { readableFor } from "@applycalm/browser-engine/page-owners";
import { type FieldPointer, pointAt } from "@applycalm/browser-engine/point";
import { personPoints } from "@applycalm/browser-engine/presses";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { KeyOptions } from "@applycalm/browser-engine/tab-keys";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { Input, WebContents } from "electron";
import {
  coloursOf,
  type PageAskToPoint,
  type PagePointEvent,
  type PointingName,
} from "../shared/page-point.ts";
import { documentOf } from "./page-find.ts";

/** The reader of `page` for `application`, or nothing while the page is not its own. */
export type PersonReads = (
  application: number,
  page: WebContents,
) => Promise<PageReader | undefined>;

type OfEach<A> = A extends unknown ? Omit<A, keyof PointingName> : never;

/** A pointing asked for, its page with its address then, and what points once the reader opened. */
interface Asked {
  readonly ask: PageAskToPoint;
  readonly page: WebContents;
  readonly address: string;
  /** Lets the person's presses count again. */
  readonly release: () => void;
  pointer?: FieldPointer;
}

export interface PagePointing extends Required<KeyOptions> {
  readonly begin: (ask: PageAskToPoint) => Promise<boolean>;
  /** Ends it, or only the one named. */
  readonly stop: (which?: PointingName) => void;
  readonly pointer: () => FieldPointer | undefined;
  /** Whether the person points now, or the page rests from it still. */
  readonly points: () => boolean;
  /** Hears the page on show, or that there is none. */
  readonly shows: (page?: WebContents) => void;
  /** Hears which application is open, and ends the pointing in another one. */
  readonly opens: (application?: number) => void;
  /** Ends a pointing whose page is no longer on show, or no longer its application's. */
  readonly check: () => void;
  /** `page` went to `address`, or loads another page with none. */
  readonly moved: (page: WebContents, address?: string) => void;
}

/** What a plain key means while the person points: a step, a pick, the end, or nothing. */
function meantBy({
  key,
  shift,
}: Pick<Input, "key" | "shift">): 1 | -1 | "pick" | "end" | undefined {
  if (key === "Escape") return "end";
  if (key === "Enter" || key === " ") return "pick";
  if (key === "ArrowDown" || (key === "Tab" && !shift)) return 1;
  return key === "ArrowUp" || key === "Tab" ? -1 : undefined;
}

/**
 * How long the page still hears nothing once a pointing ended by itself, as when the page moved:
 * the usual length of a double click. A press then under way was meant to point.
 */
export const REST_MS = 500;

/** Whether `page` is on show for `application`, which may read what it shows. */
const isOwn = (page: WebContents, shown: WebContents | undefined, application: number): boolean =>
  page === shown &&
  !page.isDestroyed() &&
  !tabOwners.isChild(page.id) &&
  tabOwners.ownerOf(page.id) === application &&
  readableFor(page, application);

export interface PagePointingOptions {
  readonly reads: PersonReads;
  /** Hears what becomes of each pointing. */
  readonly tell: (event: PagePointEvent) => void;
  /** Escape in the page is about to end it. */
  readonly onEscape: () => void;
  readonly now: () => number;
  /** Hears that a pointing began or ended, for the person's phone (phone-live.ts). */
  readonly turned: () => void;
}

/** The pointing asked for last, if it is not over, and until when the page on show rests from one. */
interface State {
  asked: Asked | undefined;
  restsUntil: number;
  shown: WebContents | undefined;
}

/** Begins and ends the pointings that `state` holds, one at a time. */
function startsAndEnds({ reads, tell, now, turned }: PagePointingOptions, state: State) {
  const say = ({ application, session }: PointingName, event: OfEach<PagePointEvent>) =>
    tell({ ...event, application, session });
  const stop = (which?: PointingName) => {
    const { asked } = state;
    if (asked === undefined || (which !== undefined && which.session !== asked.ask.session)) return;
    asked.pointer?.stop();
    asked.release();
    state.asked = undefined;
    turned();
  };
  const end = (why: "person" | "moved" | "unread") => {
    if (state.asked === undefined) return;
    const { ask } = state.asked;
    if (why !== "person") state.restsUntil = now() + REST_MS;
    stop();
    say(ask, { kind: "ended", why });
  };
  const begins = async (mine: Asked): Promise<boolean> => {
    const { ask, page } = mine;
    const application = Number(ask.application);
    const reader = await reads(application, page);
    // The person may have ended it, or left the page, while another application's reader closed.
    if (reader === undefined || state.asked !== mine) return false;
    if (!isOwn(page, state.shown, application)) return false;
    mine.pointer = pointAt(page, reader, {
      colour: coloursOf(ask.accent),
      onOver: (field) => say(ask, field === undefined ? { kind: "over" } : { kind: "over", field }),
      onPick: (field) => say(ask, { kind: "picked", field }),
      onUnread: () => end("unread"),
    });
    return true;
  };
  const begin = async (ask: PageAskToPoint): Promise<boolean> => {
    stop();
    const page = state.shown;
    if (page === undefined || !isOwn(page, page, Number(ask.application))) return false;
    const address = documentOf(page.getURL());
    const mine: Asked = { ask, page, address, release: personPoints(page) };
    state.asked = mine;
    turned();
    let began = false;
    try {
      began = await begins(mine);
      return began;
    } finally {
      // Whatever kept it from beginning, the page has the person's mouse and keys again soon.
      if (!began && state.asked === mine) {
        state.restsUntil = now() + REST_MS;
        stop();
      }
    }
  };
  return { begin, stop, end };
}

/**
 * `takes`, and with a press it takes, all that comes of holding the key: the page hears no repeat
 * of it and not that it went up, also when the pointing ended meanwhile.
 */
function wholePresses(takes: (input: Input) => boolean): (input: Input) => boolean {
  const taken = new Set<string>();
  return (input) => {
    const { code, type, isAutoRepeat } = input;
    const goesOn = taken.has(code) && (type === "keyUp" || isAutoRepeat);
    if (!goesOn || type === "keyUp") taken.delete(code);
    const now = takes(input);
    if (now && type === "keyDown") taken.add(code);
    return now || goesOn;
  };
}

/** Points at the page on show, one pointing at a time. */
export function pagePointing(options: PagePointingOptions): PagePointing {
  const state: State = { asked: undefined, restsUntil: 0, shown: undefined };
  const { begin, stop, end } = startsAndEnds(options, state);
  const rests = () => options.now() < state.restsUntil;
  const check = () => {
    const { asked, shown } = state;
    if (asked !== undefined && !isOwn(asked.page, shown, Number(asked.ask.application)))
      end("moved");
  };
  return {
    begin,
    stop,
    check,
    pointer: () => state.asked?.pointer,
    points: () => state.asked !== undefined || rests(),
    shows: (page) => {
      state.shown = page;
      check();
    },
    opens: (application) => {
      if (state.asked !== undefined && Number(state.asked.ask.application) !== application)
        end("moved");
    },
    moved: (page, address) => {
      if (state.asked?.page === page && state.asked.address !== address) end("moved");
    },
    takesMouse: (page, { type, at, clicks }) => {
      const { asked } = state;
      if (asked?.page !== page) return rests();
      if (type === "mouseDown" && clicks) asked.pointer?.press(at);
      else if (type === "mouseMove" || type === "mouseEnter") asked.pointer?.over(at);
      return true;
    },
    takesKey: wholePresses((input) => {
      if (input.control || input.meta || input.alt) return false;
      const { asked } = state;
      if (asked === undefined) return rests();
      const meant = input.type === "keyDown" ? meantBy(input) : undefined;
      if (meant === 1 || meant === -1) asked.pointer?.step(meant);
      else if (meant === "pick" && !input.isAutoRepeat) asked.pointer?.pick();
      else if (meant === "end") {
        options.onEscape();
        end("person");
      }
      return true;
    }),
  };
}
