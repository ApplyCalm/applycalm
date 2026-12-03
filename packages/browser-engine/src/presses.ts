// When the person last pressed in each tab's page, and whether an act of the agent's runs on it,
// so a form a page sends leaves only on the person's own press (ARCHITECTURE §4.4), as the owner
// chose on 2026-12-03. A change here is the owner's to read line by line (rule 28).
import type { WebContents } from "electron";

/** How long a press counts for what the page then sends, as Chromium counts a press. */
export const PRESS_COUNTS_MS = 5000;

const pressed = new WeakMap<WebContents, number>();
const acting = new WeakMap<WebContents, number>();

/** A pressed button or key is the person's. Moving the pointer, or the wheel to read, is not. */
export const presses = (type: string): boolean => type === "mouseDown" || type === "keyDown";

/** Whether an act of the agent's runs on `page` now. */
export const agentActing = (page: WebContents): boolean => (acting.get(page) ?? 0) > 0;

/**
 * Runs `act` as the agent's on `page`, so input while it runs is the act's, never the person's. A
 * press before it no longer counts, so what the page sends after the act needs a press of its own.
 */
export async function asAgent<A>(page: WebContents, act: () => Promise<A>): Promise<A> {
  pressed.delete(page);
  acting.set(page, (acting.get(page) ?? 0) + 1);
  try {
    return await act();
  } finally {
    acting.set(page, (acting.get(page) ?? 1) - 1);
  }
}

/** Notes, from now on, the time `now` gives for each press of the person's in `page`. */
export function watchPresses(page: WebContents, now: () => number): void {
  const input = (_event: unknown, seen: { readonly type: string }) => {
    if (presses(seen.type) && !agentActing(page)) pressed.set(page, now());
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", input);
}

/** Gives `page`, which `opener` opened, the opener's last press, so a form it posts there can leave. */
export function carryPress(opener: WebContents, page: WebContents): void {
  const last = pressed.get(opener);
  if (last !== undefined) pressed.set(page, last);
}

/**
 * Whether a form sent `since` ms after the person's last press may leave: the press is that recent,
 * and no act of the agent's runs. A page that sends its form on a timer, or on the agent's choice,
 * sends none.
 */
export const postMayLeave = (since: number | undefined, agent: boolean): boolean =>
  !agent && since !== undefined && since >= 0 && since <= PRESS_COUNTS_MS;

/** Whether a form `page` sends at `at` may leave, by the person's last press in it. */
export function mayPost(page: WebContents, at: number): boolean {
  const last = pressed.get(page);
  return postMayLeave(last === undefined ? undefined : at - last, agentActing(page));
}
