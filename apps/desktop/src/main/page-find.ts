// The main process's side of find on page: the find bar's searches of the tab on show, and the
// find shortcut pressed in the tab's page, which the app's own page never hears.
import { findOn, type PageFinder } from "@applycalm/browser-engine/find";
import { agentActsOn } from "@applycalm/browser-engine/presses";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, Input, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { PageAskSchema, type PageFindEvent } from "../shared/browser.ts";
import { FIND, pressedChord } from "../shared/chord.ts";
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

/** Calls `onAsk` for the person's find shortcut in `page`, which then never hears it. */
export function hearFind(page: WebContents, onAsk: () => void): void {
  page.on("before-input-event", (event, input) => {
    if (agentActsOn(page) || !asksFind(input)) return;
    event.preventDefault();
    if (!input.isAutoRepeat) onAsk();
  });
}

/** The page the open find bar searches, and the application it belonged to as the bar opened. */
interface Searched {
  readonly page: WebContents;
  readonly owner: number | undefined;
  readonly finder: PageFinder;
}

/** Answers the find bar's calls, and gives what to call with the page on show at each change. */
export function serveFind(window: BrowserWindow): (shown: WebContents) => void {
  const finders = new WeakMap<WebContents, PageFinder>();
  let shown: WebContents | undefined;
  let searched: Searched | undefined;
  const tell = (event: PageFindEvent) => {
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.pageFind, event);
  };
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
  const hear = (page: WebContents) => {
    hearFind(page, () => {
      // On macOS Electron brings the window forward with the keys, so one the person left stays.
      if (window.isFocused()) window.webContents.focus();
      tell({ kind: "asked" });
    });
    page.on("did-navigate", () => {
      if (searched?.page === page) close();
    });
  };
  handle(window, CHANNELS.findOnPage, PageAskSchema, (ask) => {
    if (shown === undefined || shown.isDestroyed()) return;
    const finder = finders.get(shown);
    if (finder === undefined) return;
    searched ??= { page: shown, owner: tabOwners.ownerOf(shown.id), finder };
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
  return (page) => {
    if (!finders.has(page)) {
      finders.set(
        page,
        findOn(page, (found) => {
          if (searched?.page === page) tell({ kind: "found", ...found });
        }),
      );
      hear(page);
    }
    shown = page;
    check();
  };
}
