// Keeps a press from a row the list moved under the pointer, as T3 Code's sidebar does
// (`Sidebar.shiftGuard.ts`). The application changed last comes first, so one that asks for the
// person can take the place of the one they are about to press.
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/** How long a moved row takes no press. One on its way as the row moved lands within it. */
const MOVED_MS = 500;
/** A move this soon after the person's own press or key is theirs, as after Settle. */
const OWN_MS = 500;
const ROWS = "li:not(:has(ul)), [data-part=folder-heading]";
const FOLLOW_UPS = ["pointerup", "click", "auxclick", "dblclick", "contextmenu"] as const;

/** Where each row stands on the screen, as if the list were scrolled to its top. */
const topsOf = (list: HTMLElement) =>
  new Map(
    [...list.querySelectorAll<HTMLElement>(ROWS)].map((row) => [
      row,
      row.getBoundingClientRect().top + list.scrollTop,
    ]),
  );

/** Letters typed in a field move no row. Enter and a shortcut can. */
function writes({ target, key, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
  const field = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
  return field && key !== "Enter" && !ctrlKey && !metaKey && !altKey;
}

function drops(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

/** Hears the person's presses before anything else does, and drops one on a row that just moved. */
function hearPresses(list: HTMLElement, movedAt: WeakMap<Element, number>) {
  let [lastInput, dropped] = [Number.NEGATIVE_INFINITY, false];
  const rowOf = ({ target }: Event) =>
    target instanceof Element && list.contains(target) ? target.closest(ROWS) : null;
  const press = (event: PointerEvent) => {
    const row = rowOf(event);
    const moved = row === null ? undefined : movedAt.get(row);
    dropped = moved !== undefined && performance.now() - moved < MOVED_MS;
    if (dropped) drops(event);
    else lastInput = performance.now();
  };
  const follow = (event: MouseEvent) => {
    // A click by the keys has no count, and goes to the row in hand wherever that stands.
    if (event.type === "click" && event.detail === 0) return;
    if (dropped && rowOf(event) !== null) drops(event);
    else if (event.type === "pointerup") lastInput = performance.now();
  };
  const key = (event: KeyboardEvent) => {
    dropped = false;
    if (!writes(event)) lastInput = performance.now();
  };
  const heard = new AbortController();
  const first = { capture: true, signal: heard.signal };
  addEventListener("pointerdown", press, first);
  for (const type of FOLLOW_UPS) addEventListener(type, follow, first);
  addEventListener("keydown", key, first);
  return { lastInput: () => lastInput, end: () => heard.abort() };
}

function shiftGuard(list: HTMLElement) {
  let tops = topsOf(list);
  const movedAt = new WeakMap<Element, number>();
  const { lastInput, end } = hearPresses(list, movedAt);
  const update = () => {
    const [now, next] = [performance.now(), topsOf(list)];
    // A list that fills from empty moved nothing under the pointer.
    const own = tops.size === 0 || now - lastInput() < OWN_MS;
    for (const [row, top] of next) {
      const before = tops.get(row);
      // After less than half a row the one aimed at is still under the pointer.
      if (before !== undefined && Math.abs(top - before) * 2 < row.offsetHeight) continue;
      if (own) movedAt.delete(row);
      else movedAt.set(row, now);
    }
    tops = next;
  };
  return { update, end };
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
