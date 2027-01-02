// Types a date in a box whose calendar opens with the focus (act.ts). Some calendars hear of a typed
// date only as a key goes up, and put their own day over it once the box is left. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { agentUses } from "./box-owner.ts";
import { readerOf } from "./calendar.ts";
import { monthsIn } from "./calendar-date.ts";
import { type Numbers, numbersOnPage } from "./calendar-page.ts";
import type { Reader } from "./calendar-parts.ts";
import type { Keep } from "./calendar-turning.ts";
import { isFocused } from "./combobox-page.ts";
import type { WaitState } from "./combobox-probe.ts";
import { loadHeld } from "./held.ts";
import { leftChange, typedChange, untilLeft } from "./held-step.ts";
import { sentSince } from "./open-box.ts";
import { asAgent } from "./presses.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

// How long Escape waits for its box, which has the focus already.
const ESCAPE_MS = 1500;

// What stood on each page before the agent typed the last date that opened a calendar. Typed in again,
// that box has the focus already, so its calendar opens no more but still has to hear of the new date.
const openedOn = new WeakMap<WebContents, JSHandle<Numbers>>();

/** Whether `box` is the one whose calendar opened last on `page`, and that page is still there. */
async function openedLast(page: WebContents, box: ElementHandle): Promise<boolean> {
  const last = openedOn.get(page);
  if (last === undefined) return false;
  return last.evaluate((was, one) => was.box === one, box).catch(() => false);
}

/** Whether `shown` holds the days of a whole month, of one or of several. */
const hasMonth = async (shown: JSHandle<Numbers>): Promise<boolean> =>
  monthsIn(await shown.evaluate(({ words }) => [...words])).length > 0;

/** Tells the page that a key went up in `box`, as after the last one a person types. */
export function keyWentUp(box: unknown, { kit: { call } }: Reader): void {
  const made: unknown = Reflect.get(globalThis, "KeyboardEvent");
  if (typeof made !== "function") return;
  const shared = { bubbles: true, composed: true, cancelable: true };
  call("EventTarget", "dispatchEvent", box, Reflect.construct(made, ["keyup", shared]));
}

/**
 * Whether `box` stands in a dialog or in another part drawn over its page, which Escape may close with
 * all its answers. So does one with more parts around it than are read.
 */
export function standsOver(box: unknown, { kit: { call, state }, is, styleOf }: Reader): boolean {
  const dialog =
    'dialog, [role~="dialog" i], [role~="alertdialog" i], [aria-modal="true" i], [popover]';
  const hostOf = (part: unknown) => {
    const root = call("Node", "getRootNode", part);
    return call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
  };
  let part = box;
  for (let steps = 0; part !== null && part !== undefined; steps += 1) {
    if (steps > 1000 || is(part, dialog) || styleOf(part, "position") === "fixed") return true;
    part =
      call("Element", "assignedSlot", part) ?? call("Node", "parentElement", part) ?? hostOf(part);
  }
  return state.unread;
}

/**
 * Runs `change`, the agent's typing of `text` in `box`, as `typedChange` does. Where a month of days
 * opened with it, the page then hears a key go up, in the same hold as the typing, as a page may send
 * its form for either. Escape closes the calendar after that, or it may lie over what the agent presses
 * next. None goes to a box that stands over its page, nor once the page sent something.
 */
export async function typedDate(
  box: ElementHandle,
  text: string,
  working: Working,
  change: () => Promise<void>,
): Promise<void> {
  // A date has a number, and a look at the page takes time.
  if (!/\p{Nd}/u.test(text)) return typedChange(box, text, working, change);
  const { page, ended } = working;
  const [from, sent] = [Date.now(), sentSince(page)];
  const kept: JSHandle[] = [];
  const keep: Keep = (handle) => {
    kept.push(handle);
    return handle;
  };
  const shown = async (before?: JSHandle<Numbers>) =>
    box.evaluateHandle(numbersOnPage, { reader: await readerOf(box, keep), before });
  const before = await shown();
  const opens = async () => hasMonth(keep(await shown(before)));
  // A box that has the focus already, as after a Tab, opened its calendar before this act. Another box
  // may have opened that one, so it hears of the date but gets no Escape.
  const stood = (await isFocused(box)) && (await hasMonth(before));
  // The text stands in its box by now and is read back after the steps below, so one that fails or is
  // stopped is no failure of the act. A page that is leaving answers nothing (held.ts).
  const step = async (run: (mayDrive: () => void) => Promise<boolean>): Promise<boolean> =>
    !sent() && !loadHeld(page, from) && untilLeft(working, run, false).catch(() => false);
  let opened = false;
  try {
    await typedChange(box, text, working, async () => {
      await change();
      opened = await step(async (mayDrive) => {
        const opensNow = await opens();
        if (!opensNow && !stood && !(await openedLast(page, box))) return false;
        const reader = await readerOf(box, keep);
        mayDrive();
        if (!sent()) await box.evaluate(keyWentUp, reader);
        return opensNow;
      });
    });
    const closes = async () =>
      (await opens()) &&
      (await isFocused(box)) &&
      !(await box.evaluate(standsOver, await readerOf(box, keep)));
    const escape = async () => {
      await box.press("Escape", { timeout: ESCAPE_MS, signal: ended });
      agentUses(page);
    };
    if (opened && (await step(closes)))
      await Promise.allSettled([leftChange(working, () => asAgent(page, escape))]);
  } finally {
    const last = opened ? openedOn.get(page) : before;
    if (opened) openedOn.set(page, before);
    if (last !== undefined) kept.push(last);
    const gone = Promise.allSettled(kept.map((handle) => handle.dispose()));
    if (!loadHeld(page, from)) await gone;
  }
}
