// The person's presses in the pages of the browser's tabs. One in a page of an application that
// waits in the line with its page given back takes the page back, and one in the page of a site card
// keeps that page, as they may have typed in it. One in a tab they opened takes nothing back, and
// neither does a key of the menu's that changes nothing in the page, such as copy.
import { markStarted } from "@applycalm/browser-engine/page-started";
import { agentPresses, type Heard, pressesIn, type Seen } from "@applycalm/browser-engine/presses";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { app, type WebContents } from "electron";
import { menuOnly } from "./page-keys.ts";

/** Calls `used` at each press of the person's in a page of an application, in every tab opened. */
export function watchUses(used: (application: number) => void): void {
  app.on("web-contents-created", (_event, page: WebContents) => {
    const { id } = page;
    const input = (event: Heard, seen: Seen) => {
      const agents = agentPresses(page);
      // The app takes its own shortcuts from the page after this hears the key.
      queueMicrotask(() => {
        if (agents || !pressesIn(event, seen)) return;
        tabOwners.personUsed(id);
        if (!page.isDestroyed()) markStarted(page);
        const owner = tabOwners.ownerOf(id);
        if (owner !== undefined && !tabOwners.isOwn(id)) used(owner);
      });
    };
    page.on("before-mouse-event", input);
    page.on("before-input-event", (event, key) => {
      if (!menuOnly(key, process.platform)) input(event, key);
    });
  });
}
