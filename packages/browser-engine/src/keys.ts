// The keys a page hears: only those pressed in it. A key held on a button of the app that gives
// the page the keyboard, as Review the form does, would otherwise repeat into the page and send
// its form as the person's own press (ARCHITECTURE §4.4).
import type { WebContents } from "electron";
import { agentPresses } from "./presses.ts";

/** Keeps from `page` each key that went down elsewhere, until it is pressed in the page itself. */
export function watchKeys(page: WebContents): void {
  const down = new Set<string>();
  page.on("blur", () => down.clear());
  page.on("before-input-event", (event, { type, isAutoRepeat, code }) => {
    if (type === "keyDown" && !isAutoRepeat) down.add(code);
    else if (down.has(code)) {
      if (type === "keyUp") down.delete(code);
      // The agent's own keys go through, and what a page sends meanwhile is held.
    } else if (!agentPresses(page)) event.preventDefault();
  });
}
