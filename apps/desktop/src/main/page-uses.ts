// The person's presses in the pages of the browser's tabs, for an application that waits in the
// line with its page given back: a press there takes the page back.
import { agentPresses, type Heard, pressesIn, type Seen } from "@applycalm/browser-engine/presses";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { app, type WebContents } from "electron";

/** Calls `used` at each press of the person's in a page of an application, in every tab opened. */
export function watchUses(used: (application: number) => void): void {
  app.on("web-contents-created", (_event, page: WebContents) => {
    const { id } = page;
    const input = (event: Heard, seen: Seen) => {
      const agents = agentPresses(page);
      // The app takes its own shortcuts from the page after this hears the key.
      queueMicrotask(() => {
        const owner = tabOwners.ownerOf(id);
        if (!agents && owner !== undefined && pressesIn(event, seen)) used(owner);
      });
    };
    page.on("before-mouse-event", input);
    page.on("before-input-event", input);
  });
}
