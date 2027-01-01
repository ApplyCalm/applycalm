// What the end-to-end tests of the searchable pickers share: the open search box, the inert page
// behind a list, and a hold on the page's animation frames, the clock's stand-in (rule 19).
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { agentPicker } from "./agent-menu.ts";
import { shown } from "./app.ts";
import type { Say } from "./messages.ts";

/** The open dropdown's search box, once it has the keys, which it gets a frame after it shows. */
export async function searchOf(page: Page, say: Say): Promise<Locator> {
  const search = page.getByRole("combobox", { name: say("picker.search") });
  await shown(search.and(page.locator(":focus")));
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

/** Closes the agent picker with Done, which leaves the pick on its button and the focus there. */
export async function pressDone(page: Page, say: Say): Promise<void> {
  const popup = page.locator("[data-part=agent-popup]");
  const picked = await agentPicker(page).innerText();
  await popup.getByRole("button", { name: say("composer.pickDone"), exact: true }).click();
  await shown(popup, { state: "hidden" });
  assert.equal(await agentPicker(page).innerText(), picked);
  await shown(agentPicker(page).and(page.locator(":focus")));
}

/** Whether the open agent picker lies inside the window and leaves the whole of its button in sight. */
export const buttonInSight = (page: Page) =>
  agentPicker(page).evaluate((button) => {
    const at = button.getBoundingClientRect();
    const menu = document.querySelector("[data-part=agent-popup]")?.getBoundingClientRect();
    if (menu === undefined) throw new Error("The picker is not open");
    const inWindow = [at, menu].every(
      (box) =>
        box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
    );
    return inWindow && (menu.bottom <= at.top || menu.top >= at.bottom);
  });
