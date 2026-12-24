// The main process's side of find on page: the find bar's searches of the tab on show, and the
// find shortcut pressed in the tab's page, which the app's own page never hears.
import { findOn, type PageFinder } from "@applycalm/browser-engine/find";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, Input, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { PageAskSchema, type PageFindEvent } from "../shared/browser.ts";
import { FIND, pressedChord } from "../shared/chords.ts";
import { handle } from "./ipc.ts";
import { agentHas } from "./tab-driver.ts";

/** Whether a key press in the tab's page is the find shortcut. */
const asksFind = (input: Input): boolean =>
  input.type === "keyDown" &&
  !input.isComposing &&
  pressedChord(
    {
      key: input.key,
      code: input.code,
      metaKey: input.meta,
      ctrlKey: input.control,
      altKey: input.alt,
      shiftKey: input.shift,
    },
    process.platform === "darwin",
    FIND,
  );

/** Takes the find shortcut from a tab's page, which then never hears it, and calls `onAsk` for it. */
export const takesFind =
  (onAsk: () => void) =>
  (input: Input): boolean => {
    if (!asksFind(input)) return false;
    if (!input.isAutoRepeat) onAsk();
    return true;
  };

/** A page's address without the part of it in view, which a page can change as it scrolls. */
export const documentOf = (address: string): string => address.split("#", 1)[0] ?? address;

/** The page the open find bar searches, with its address and its application as the bar opened. */
interface Searched {
  readonly page: WebContents;
  readonly address: string;
  readonly owner: number | undefined;
  readonly finder: PageFinder;
}

/** Calls `left` as `page` goes elsewhere: with no address for a page it loads, and else with it. */
export function followMoves(page: WebContents, left: (address?: string) => void): void {
  page.on("did-navigate", () => left());
  // Many job sites change the job on show with no load, as on Back.
  page.on("did-navigate-in-page", (_event, address, mainFrame) => {
    if (mainFrame) left(documentOf(address));
  });
}

/** Gives the app's own page the keys that a tab's page has. */
export function takeKeys(window: BrowserWindow): void {
  // On macOS Electron brings the window forward with the keys, so one the person left stays.
  if (!window.isDestroyed() && window.isFocused()) window.webContents.focus();
}

const teller = (window: BrowserWindow) => (event: PageFindEvent) => {
  if (!window.isDestroyed()) window.webContents.send(CHANNELS.pageFind, event);
};

export interface ServedFind {
  /** Hears the page on show at each change of the tabs, or that there is none. */
  readonly shows: (page?: WebContents) => void;
  /** Whether find on page takes a key pressed in a tab's page. */
  readonly takesKey: (input: Input) => boolean;
}

/** Answers the find bar's calls, and the find shortcut pressed in the page. */
export function serveFind(window: BrowserWindow): ServedFind {
  const finders = new WeakMap<WebContents, PageFinder>();
  let shown: WebContents | undefined;
  let searched: Searched | undefined;
  // The words asked for last, which each count goes back with, as the bar can hold newer ones.
  let text = "";
  const tell = teller(window);
  const end = () => {
    searched?.finder.stop();
    searched = undefined;
  };
  // The page left, or the tab went to another page or application, so the bar goes too.
  const close = () => {
    if (searched === undefined) return;
    end();
    tell({ kind: "closed" });
  };
  const takesKey = takesFind(() => {
    takeKeys(window);
    tell({ kind: "asked" });
  });
  handle(window, CHANNELS.findOnPage, PageAskSchema, (ask) => {
    if (shown === undefined || shown.isDestroyed()) return;
    const finder = finders.get(shown);
    if (finder === undefined) return;
    const address = documentOf(shown.getURL());
    searched ??= { page: shown, address, owner: tabOwners.ownerOf(shown.id), finder };
    text = ask.text;
    searched.finder.look(ask);
  });
  handle(window, CHANNELS.stopFind, Schema.Boolean, (toPage) => {
    const back = toPage ? searched?.page : undefined;
    end();
    if (back === undefined || back.isDestroyed()) return false;
    // The next key in the agent's own tab would take it from the agent. A tab that one opened takes
    // no key from it.
    if (agentHas(back.id) && !tabOwners.isChild(back.id)) return false;
    if (window.isFocused()) back.focus();
    return true;
  });
  const check = () => {
    if (searched === undefined) return;
    const { page, owner } = searched;
    if (page !== shown || page.isDestroyed() || tabOwners.ownerOf(page.id) !== owner) close();
  };
  // Another application's turn takes the tab before it opens a page there.
  window.once("closed", tabOwners.onBind(check));
  const shows = (page?: WebContents) => {
    if (page !== undefined && !finders.has(page)) {
      finders.set(
        page,
        findOn(page, (found) => {
          if (searched?.page === page) tell({ kind: "found", text, ...found });
        }),
      );
      followMoves(page, (address) => {
        if (searched?.page === page && searched.address !== address) close();
      });
    }
    shown = page;
    check();
  };
  return { shows, takesKey };
}
