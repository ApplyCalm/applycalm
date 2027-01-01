// Keeps a press from a row the list moved under the pointer, as T3 Code's sidebar does
// (`Sidebar.shiftGuard.ts`). The application changed last comes first, so one that asks for the
// person can take the place of the one they are about to press.
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/** How long a moved row takes no pointer. A press on its way as the row moved lands within it. */
const MOVED_MS = 500;
/** A move this soon after the person's own press or key is theirs, as after Settle. */
const OWN_MS = 500;
const ROWS = "li:not([data-part=folder], :has(ul)), [data-part=folder] > :not(ul)";
const ALONE = new Set(["Shift", "Control", "Alt", "Meta"]);

/** Where each row stands on the screen, which is where the pointer meets it. */
const topsOf = (list: HTMLElement) =>
  new Map(
    [...list.querySelectorAll(ROWS)].map((row) => [row, row.getBoundingClientRect().top] as const),
  );

/** Whether a key can move a row. A letter typed in a field can't, nor can Shift alone. */
function acts({ target, key, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
  if (ALONE.has(key)) return false;
  const field = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
  return !field || key === "Enter" || ctrlKey || metaKey || altKey;
}

/** When the person last pressed something, but for a press the resting rows let through. */
function ownInput(list: HTMLElement, signal: AbortSignal) {
  let [last, pressed] = [Number.NEGATIVE_INFINITY, false];
  const now = () => {
    last = performance.now();
  };
  const heard = { capture: true, signal };
  const down = ({ target }: PointerEvent) => {
    const missed = target instanceof Element && list.contains(target) && !target.closest(ROWS);
    pressed = !missed;
    if (pressed) now();
  };
  addEventListener("pointerdown", down, heard);
  const up = () => {
    if (pressed) now();
  };
  const key = (event: KeyboardEvent) => {
    if (acts(event)) now();
  };
  addEventListener("pointerup", up, heard);
  addEventListener("keydown", key, heard);
  return () => last;
}

function shiftGuard(list: HTMLElement) {
  let tops = topsOf(list);
  const resting = new Map<Element, ReturnType<typeof setTimeout>>();
  const wakes = (row: Element) => {
    clearTimeout(resting.get(row));
    resting.delete(row);
    row.removeAttribute("data-moved");
  };
  const rests = (row: Element) => {
    wakes(row);
    // The style lets the pointer through it, so no part of a press reaches the row.
    row.setAttribute("data-moved", "");
    resting.set(row, setTimeout(wakes, MOVED_MS, row));
  };
  const heard = new AbortController();
  const lastInput = ownInput(list, heard.signal);
  // The person's own scroll moves the rows for them. One the browser made is measured by then.
  const scrolled = ({ target }: Event) => {
    // The list itself, or a part around it that scrolls as one.
    if (target instanceof Node && target.contains(list)) tops = topsOf(list);
  };
  addEventListener("scroll", scrolled, { capture: true, signal: heard.signal });
  return {
    /** Runs after each draw that can move the rows. */
    update: () => {
      const next = topsOf(list);
      // A list that fills from empty moved nothing under the pointer.
      const own = tops.size === 0 || performance.now() - lastInput() < OWN_MS;
      for (const [row, top] of next) {
        const before = tops.get(row);
        if (top === before) continue;
        // After less than half a row the one aimed at is still under the pointer.
        if (before !== undefined && Math.abs(top - before) * 2 < row.clientHeight) continue;
        if (own) wakes(row);
        else rests(row);
      }
      tops = next;
    },
    end: () => {
      heard.abort();
      for (const row of resting.keys()) wakes(row);
    },
  };
}

/** Guards the rows of `list`, which its component draws. */
export function useShiftGuard(list: RefObject<HTMLElement | null>): void {
  const guard = useRef<ReturnType<typeof shiftGuard>>(undefined);
  useEffect(() => {
    if (list.current === null) return undefined;
    const mine = shiftGuard(list.current);
    guard.current = mine;
    return () => mine.end();
  }, [list]);
  // Any draw can move them, as a row or a folder comes or goes.
  useLayoutEffect(() => guard.current?.update());
}
