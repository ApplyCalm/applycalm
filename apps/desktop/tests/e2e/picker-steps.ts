// What the end-to-end tests of the searchable pickers share: the open search box, the inert page
// behind a list, and a hold on the page's animation frames, the clock's stand-in (rule 19).
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { shown } from "./app.ts";
import type { Say } from "./messages.ts";

/** The open dropdown's search box, once it shows, and whether it has the keys. */
export async function searchOf(page: Page, say: Say): Promise<Locator> {
  const search = page.getByRole("combobox", { name: say("picker.search") });
  await shown(search);
  assert.equal(await search.evaluate((field) => field === document.activeElement), true);
  return search;
}

/**
 * Holds the page's animation frames until a "frames-go" event, then runs them at the next frame,
 * or at once, in the event's own task, when its detail is "now".
 */
export function holdFrames(): void {
  const held = new Map<number, FrameRequestCallback>();
  const frame = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  // Below -1, so a held frame's number is never one Chromium gave, nor the -1 that Floating UI
  // cancels to mean no frame.
  let last = -1;
  window.requestAnimationFrame = (callback) => {
    last -= 1;
    held.set(last, callback);
    return last;
  };
  window.cancelAnimationFrame = (id) => {
    if (!held.delete(id)) cancel(id);
  };
  addEventListener(
    "frames-go",
    (event) => {
      Object.assign(window, { requestAnimationFrame: frame, cancelAnimationFrame: cancel });
      const now = event instanceof CustomEvent && event.detail === "now";
      for (const callback of held.values()) {
        if (now) callback(performance.now());
        else frame(callback);
      }
    },
    { once: true },
  );
}

/** Whether `part` lies in an inert part of the page. */
export const inert = (part: Locator) =>
  part.evaluate((element) => element.closest("[inert]") !== null);
