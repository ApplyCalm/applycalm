// The main process's side of pointing at a field: while the person points, the app takes their
// mouse and their plain keys from the tab's page, which hears neither, and tells its own page which
// field they mean (browser-engine point.ts).
import { type FieldPointer, pointAt } from "@applycalm/browser-engine/point";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { KeyOptions } from "@applycalm/browser-engine/tab-keys";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, Input, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  coloursOf,
  type PageAskToPoint,
  PageAskToPointSchema,
  type PagePointEvent,
  PointStepSchema,
} from "../shared/page-point.ts";
import { handle } from "./ipc.ts";
import { documentOf, followMoves, takeKeys } from "./page-find.ts";

/** The reader of the first tab for `application`, or nothing while the tab is not its own. */
export type PersonReads = (application: number) => Promise<PageReader | undefined>;

/** The page pointed at, with its address and its application as the pointing began. */
interface Pointed {
  readonly page: WebContents;
  readonly address: string;
  readonly owner: number;
  readonly pointer: FieldPointer;
}

export interface ServedPointing extends Required<KeyOptions> {
  /** Hears the page on show at each change of the tabs. */
  readonly shows: (page: WebContents) => void;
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

/** The pointing under way in a window, if any: how it begins, what it is at and how it ends. */
function pointingIn(window: BrowserWindow, reads: PersonReads) {
  let shown: WebContents | undefined;
  let pointed: Pointed | undefined;
  // Counts the asks to begin and to end, so one that waited for the reader knows it is the last.
  let asks = 0;
  const tell = (event: PagePointEvent) => {
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.pagePoint, event);
  };
  const stop = () => {
    asks += 1;
    pointed?.pointer.stop();
    pointed = undefined;
  };
  const end = (why: "person" | "moved" | "unread") => {
    if (pointed === undefined) return;
    stop();
    tell({ kind: "ended", why });
  };
  const isOwn = (page: WebContents | undefined, owner: number): page is WebContents =>
    page !== undefined &&
    page === shown &&
    !page.isDestroyed() &&
    !tabOwners.isChild(page.id) &&
    tabOwners.ownerOf(page.id) === owner;
  const begin = async ({ application, accent }: PageAskToPoint): Promise<boolean> => {
    stop();
    const [ask, page, owner] = [asks, shown, Number(application)];
    if (!isOwn(page, owner)) return false;
    const reader = await reads(owner);
    // The person may have ended it, or left the page, while another application's reader closed.
    if (reader === undefined || ask !== asks || !isOwn(page, owner)) return false;
    const pointer = pointAt(page, reader, {
      colour: coloursOf(accent),
      onOver: (field) => tell(field === undefined ? { kind: "over" } : { kind: "over", field }),
      onPick: (field) => tell({ kind: "picked", field }),
      onUnread: () => end("unread"),
    });
    pointed = { page, address: documentOf(page.getURL()), owner, pointer };
    return true;
  };
  /** Ends a pointing whose page is no longer on show, or no longer its application's. */
  const check = () => {
    if (pointed !== undefined && !isOwn(pointed.page, pointed.owner)) end("moved");
  };
  const shows = (page: WebContents) => {
    shown = page;
    check();
  };
  return { begin, stop, end, check, shows, now: () => pointed };
}

/** Answers the page's calls to point at the fields of the tab on show. */
export function servePointing(window: BrowserWindow, reads: PersonReads): ServedPointing {
  const { begin, stop, end, check, shows, now } = pointingIn(window, reads);
  const followed = new WeakSet<WebContents>();
  // The key that ended it goes up after, and the page hears that no more than its press.
  let lifting: string | undefined;
  handle(window, CHANNELS.pointAtPage, PageAskToPointSchema, begin);
  handle(window, CHANNELS.stopPointing, Schema.Undefined, stop);
  handle(window, CHANNELS.stepPoint, PointStepSchema, (by) => now()?.pointer.step(by));
  handle(window, CHANNELS.pickPoint, Schema.Undefined, () => now()?.pointer.pick());
  window.once("closed", tabOwners.onBind(check));
  window.once("closed", stop);
  // The app's own page went away with what it showed of the pointing, so the tab is free again.
  window.webContents.on("did-navigate", stop);
  window.webContents.on("render-process-gone", stop);
  return {
    shows: (page) => {
      if (!followed.has(page)) {
        followed.add(page);
        followMoves(page, (address) => {
          const pointed = now();
          if (pointed?.page === page && pointed.address !== address) end("moved");
        });
      }
      shows(page);
    },
    takesMouse: (page, { type, at }) => {
      const pointed = now();
      if (pointed?.page !== page) return false;
      if (type === "mouseDown") pointed.pointer.press(at);
      else if (type === "mouseMove" || type === "mouseEnter") pointed.pointer.over(at);
      return true;
    },
    takesKey: (input) => {
      if (input.type === "keyUp" && input.key === lifting) {
        lifting = undefined;
        return true;
      }
      const pointer = now()?.pointer;
      if (pointer === undefined || input.control || input.meta || input.alt) return false;
      const meant = input.type === "keyDown" ? meantBy(input) : undefined;
      if (meant === 1 || meant === -1) pointer.step(meant);
      else if (meant === "pick" && !input.isAutoRepeat) pointer.pick();
      else if (meant === "end") {
        lifting = input.key;
        takeKeys(window);
        end("person");
      }
      return true;
    },
  };
}
