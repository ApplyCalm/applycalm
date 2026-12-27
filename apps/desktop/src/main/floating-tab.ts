// The small view of the agent's tab over the app's other pages (T3_FEATURES §7). It is made of the
// engine's pictures of a tab, as a phone's live tab is, and goes to the app's own page alone.
import { type Viewer, watchTab } from "@applycalm/browser-engine/pictures";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, WebContents } from "electron";
import { Schema } from "effect";
import {
  FLOATING_CHANNELS,
  FloatingAskSchema,
  type FloatingPicture,
} from "../shared/floating-tab.ts";
import { handle } from "./ipc.ts";
import type { LiveTabs } from "./live-tabs.ts";

/** How long each picture stays at least. A small view needs no more than two a second. */
const EVERY_MS = 500;

interface Seen {
  readonly page: WebContents;
  readonly viewer: Viewer;
}

/**
 * Serves the page's small view, and gives what looks again at which page it is of, once the tabs
 * or their applications changed.
 */
export function serveFloating(
  window: BrowserWindow,
  live: Pick<LiveTabs, "tabs" | "pageOf">,
): () => void {
  let wished: number | undefined;
  let seen: Seen | undefined;
  /** The page the agent works in for the application, the first of its tabs. */
  const pageNow = () => {
    if (wished === undefined || window.isDestroyed()) return undefined;
    const first = live.tabs().find(({ application }) => application === wished)?.state.tabs[0];
    // A first tab with no page is left out, and the one after it is not the agent's.
    return first && !tabOwners.isChild(first.id) ? live.pageOf(first.id) : undefined;
  };
  const shows = (picture: FloatingPicture | null) => {
    if (!window.isDestroyed()) window.webContents.send(FLOATING_CHANNELS.picture, picture);
  };
  const leave = () => {
    seen?.viewer.leave();
    seen = undefined;
  };
  const watches = (page: WebContents, application: number): Viewer =>
    watchTab<true>(page, {
      // A tab that passed to another application shows nothing of it under this one's name.
      mark: async () => (tabOwners.ownerOf(page.id) === application ? true : undefined),
      picture: ({ number, width, height, jpeg }) => {
        const address = `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`;
        shows({ application: String(application), number, width, height, address });
      },
      ended: () => {
        leave();
        shows(null);
      },
    });
  const look = () => {
    const page = pageNow();
    if (page === seen?.page) return;
    if (seen !== undefined) shows(null);
    leave();
    if (page !== undefined && wished !== undefined) seen = { page, viewer: watches(page, wished) };
  };
  handle(window, FLOATING_CHANNELS.watch, FloatingAskSchema, (application) => {
    wished = application === null ? undefined : Number(application);
    leave();
    look();
  });
  handle(window, FLOATING_CHANNELS.seen, Schema.Int, (number) => {
    const { viewer } = seen ?? {};
    setTimeout(() => viewer?.seen(number), EVERY_MS);
  });
  window.once("closed", leave);
  return look;
}
