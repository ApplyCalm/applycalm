// The main process's side of pointing at a field: the app's page asks for it, steps and picks here,
// and hears which field the person means (page-pointing.ts).
import type { KeyOptions } from "@applycalm/browser-engine/tab-keys";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { PageAskToPointSchema, PointingNameSchema, PointStepSchema } from "../shared/page-point.ts";
import { handle } from "./ipc.ts";
import { followMoves, takeKeys } from "./page-find.ts";
import { pagePointing, type PersonReads, REST_MS } from "./page-pointing.ts";

export type { PersonReads } from "./page-pointing.ts";

export interface ServedPointing extends Required<KeyOptions> {
  /** Hears the page on show at each change of the tabs, or that there is none. */
  readonly shows: (page?: WebContents) => void;
  /** Hears which application the person opens. */
  readonly opens: (application?: number) => void;
  /** Whether the person points now, or the page rests from it still. */
  readonly points: () => boolean;
}

/** Answers the page's calls to point at the fields of the tab on show. `turned` hears each begin and end. */
export function servePointing(
  window: BrowserWindow,
  reads: PersonReads,
  turned: () => void,
): ServedPointing {
  const pointing = pagePointing({
    reads,
    turned: () => {
      turned();
      // The page may rest from it for a while yet.
      setTimeout(turned, REST_MS + 20);
    },
    tell: (event) => {
      if (!window.isDestroyed()) window.webContents.send(CHANNELS.pagePoint, event);
    },
    onEscape: () => takeKeys(window),
    now: Date.now,
  });
  const { begin, stop, pointer, points, shows, opens, check, moved, takesKey, takesMouse } =
    pointing;
  const followed = new WeakSet<WebContents>();
  handle(window, CHANNELS.pointAtPage, PageAskToPointSchema, begin);
  handle(window, CHANNELS.stopPointing, PointingNameSchema, stop);
  handle(window, CHANNELS.stepPoint, PointStepSchema, (by) => pointer()?.step(by));
  handle(window, CHANNELS.pickPoint, Schema.Undefined, () => pointer()?.pick());
  window.once("closed", tabOwners.onBind(check));
  window.once("closed", () => stop());
  // The app's own page went away with what it showed of the pointing, so the tab is free again.
  window.webContents.on("did-navigate", () => stop());
  window.webContents.on("render-process-gone", () => stop());
  return {
    shows: (page) => {
      if (page !== undefined && !followed.has(page)) {
        followed.add(page);
        followMoves(page, (address) => moved(page, address));
      }
      shows(page);
    },
    opens,
    points,
    takesKey,
    takesMouse,
  };
}
