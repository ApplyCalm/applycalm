// Types a date in a box and lets the calendar of its page hear of it (act.ts). Some calendars hear of a
// typed date only as a key goes up, and put their own day over it once the box is left. A change here is
// the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { readerOf } from "./calendar.ts";
import { monthsIn } from "./calendar-date.ts";
import { numbersOnPage } from "./calendar-page.ts";
import type { Reader } from "./calendar-parts.ts";
import type { Keep } from "./calendar-turning.ts";
import type { WaitState } from "./combobox-probe.ts";
import { loadHeld } from "./held.ts";
import { focusChange, movesOver, typedChange, untilLeft } from "./held-step.ts";
import { sentSince } from "./open-box.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

// The box on each page that the agent typed in last with a calendar on it. Once that calendar closed
// with the focus still in the box, it opens no more as the agent types there again, and has to hear of
// the new date all the same.
const datedLastOn = new WeakMap<WebContents, ElementHandle>();
const followed = new WeakSet<WebContents>();

/** Forgets the box of `page` once it shows another document. */
function followDated(page: WebContents): void {
  if (followed.has(page)) return;
  followed.add(page);
  page.on("did-navigate", () => datedLastOn.delete(page));
}

/** Whether `box` is the one the agent typed in last with a calendar on `page`. */
async function datedLast(page: WebContents, box: ElementHandle): Promise<boolean> {
  const last = datedLastOn.get(page);
  // A box of another frame can't be compared with this one, so it is another.
  return (await last?.evaluate((node, one) => node === one, box).catch(() => false)) === true;
}

/** Keeps `box` beyond this act, in place of the one kept before. */
async function keepDated(page: WebContents, box: ElementHandle): Promise<void> {
  const [before, kept] = [datedLastOn.get(page), await box.evaluateHandle((node) => node)];
  followDated(page);
  const element = kept.asElement();
  if (element !== null) datedLastOn.set(page, element);
  await before?.dispose();
}

/** Whether the page of `box` shows the days of a whole month, of one or of several. */
async function showsMonth(box: ElementHandle, reader: JSHandle<Reader>, keep: Keep) {
  const shown = keep(await box.evaluateHandle(numbersOnPage, { reader }));
  return monthsIn(await shown.evaluate(({ words }) => [...words])).length > 0;
}

/** Tells the page that a key went up in `box`, as after the last one a person types. */
function keyWentUp(box: unknown, { kit: { call } }: Reader): void {
  const made: unknown = Reflect.get(globalThis, "KeyboardEvent");
  if (typeof made !== "function") return;
  const shared = { bubbles: true, composed: true, cancelable: true };
  call("EventTarget", "dispatchEvent", box, Reflect.construct(made, ["keyup", shared]));
}

/**
 * Runs `change`, the agent's typing of `text` in `box`, as `typedChange` does. Where a month of days
 * shows then and the page sent nothing, the page hears a key go up in the box. That is a step of its own,
 * as a page may fill what its form still misses as it hears the text, and send the form for the key.
 */
export async function typedDate(
  box: ElementHandle,
  text: string,
  working: Working,
  change: () => Promise<void>,
): Promise<void> {
  const { page } = working;
  const [from, sent] = [Date.now(), sentSince(page)];
  await typedChange(box, text, working, change);
  // A date has a number, and a look at the page takes time. One that is leaving answers nothing.
  if (!/\p{Nd}/u.test(text) || sent() || loadHeld(page, from)) return;
  const tells = async (stillAtWork: () => void) => {
    const kept: JSHandle[] = [];
    const keep: Keep = (handle) => {
      kept.push(handle);
      return handle;
    };
    try {
      stillAtWork();
      const reader = await readerOf(box, keep);
      const last = await datedLast(page, box);
      if (!last && !(await showsMonth(box, reader, keep))) return;
      if (!last) await keepDated(page, box);
      const at = { ...working, stillAtWork, since: from };
      // This ends once the page goes away, or the person's presses would pass for the agent's.
      const key = async (asked: () => void) => {
        asked();
        if (!sent()) await box.evaluate(keyWentUp, reader);
      };
      await focusChange(box, text, at, () => untilLeft(at, key, undefined));
    } finally {
      await Promise.allSettled(kept.map((handle) => handle.dispose()));
    }
  };
  // The text stands in its box by now and is read back after this, so a look that fails or is stopped
  // is no failure of the act.
  await untilLeft(working, tells, undefined).catch(() => undefined);
  await movesOver(page);
}
