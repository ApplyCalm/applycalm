// T3 Code's useResizeDrag (apps/web/src/hooks/useResizeDrag.ts): a pointer drag along one end edge,
// held by pointer capture, that sizes once a frame and ends on release, blur or lost capture.
import { type PointerEvent, useState } from "react";
import { outward } from "./pane-widths.ts";

/** How far a drag may size, which can change in the middle of one. */
export interface Bounds {
  readonly min: number;
  readonly max: number;
}

/** What one drag sizes, read when the pointer goes down, its bounds as they are then. */
export interface DragSession extends Bounds {
  readonly width: number;
  /** Each frame: the width within the bounds, and the one the pointer asks for. */
  readonly resize: (width: number, raw: number) => void;
  /** On release. `moved` says the pointer went further than a click's tremble. */
  readonly finish: (width: number, raw: number, moved: boolean) => void;
  /** The drag ended with no release, as on a blur: what it changed goes back. */
  readonly cancel: () => void;
}

/** Reads what a press sizes, from the handle it is on, or none for a press to ignore. */
export type DragStart = (event: PointerEvent<HTMLElement>) => DragSession | undefined;

interface Active {
  readonly session: DragSession;
  readonly target: HTMLElement;
  readonly pointerId: number;
  readonly startX: number;
  readonly rtl: boolean;
  bounds: Bounds;
  x: number;
  width: number;
  raw: number;
  moved: boolean;
  frame: number | undefined;
}

/** A click's tremble, under which a press is no drag. */
const TREMBLE = 2;

/** Where the pointer is now, by a move or by its release. */
function goTo(active: Active, x: number): void {
  active.x = x;
  if (Math.abs(x - active.startX) > TREMBLE) active.moved = true;
}

function flush(active: Active): void {
  const { session, bounds } = active;
  active.raw = session.width + outward(active.startX, active.x, active.rtl);
  active.width = Math.max(bounds.min, Math.min(bounds.max, active.raw));
  session.resize(active.width, active.raw);
}

function opened(event: PointerEvent<HTMLElement>, session: DragSession): Active {
  const target = event.currentTarget;
  return {
    session,
    target,
    pointerId: event.pointerId,
    startX: event.clientX,
    rtl: getComputedStyle(target).direction === "rtl",
    bounds: { min: session.min, max: session.max },
    x: event.clientX,
    width: session.width,
    raw: session.width,
    moved: false,
    frame: undefined,
  };
}

function closed(active: Active, released: boolean): void {
  if (active.frame !== undefined) cancelAnimationFrame(active.frame);
  if (active.target.hasPointerCapture(active.pointerId)) {
    active.target.releasePointerCapture(active.pointerId);
  }
  document.body.style.removeProperty("cursor");
  document.body.style.removeProperty("user-select");
  if (!released) {
    active.session.cancel();
    return;
  }
  flush(active);
  active.session.finish(active.width, active.raw, active.moved);
}

export interface DragHandlers {
  readonly ref: (node: HTMLElement | null) => (() => void) | undefined;
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  readonly onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
}

/** Holds the pointer for the drag, or lets the press go when the page cannot hold it. */
function held(event: PointerEvent<HTMLElement>, session: DragSession): boolean {
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // As T3 Code's: a pointer that is not down, as a script's press has, cannot be held, so the
    // press starts no drag and what its start changed goes back.
    session.cancel();
    return false;
  }
  event.preventDefault();
  document.body.style.setProperty("cursor", "col-resize");
  document.body.style.setProperty("user-select", "none");
  return true;
}

function createDrag() {
  let drag: Active | undefined;
  const end = (released: boolean) => {
    const active = drag;
    if (active === undefined) return;
    // Cleared first: letting go of the capture can send lostpointercapture at once.
    drag = undefined;
    removeEventListener("blur", onBlur);
    closed(active, released);
  };
  const onBlur = () => end(false);
  const ours = (event: PointerEvent<HTMLElement>) =>
    drag !== undefined && drag.pointerId === event.pointerId ? drag : undefined;
  const begin = (event: PointerEvent<HTMLElement>, start: DragStart) => {
    if (event.button !== 0 || drag !== undefined) return;
    const session = start(event);
    if (session === undefined || !held(event, session)) return;
    drag = opened(event, session);
    addEventListener("blur", onBlur);
  };
  // As T3 Code's: the bounds can change mid-drag, as when the sidebar shows or the window narrows,
  // and the render that carries them redraws the pane, so the pointer's width is drawn again.
  const refresh = (bounds: Bounds) => {
    if (drag === undefined) return;
    drag.bounds = bounds;
    flush(drag);
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const active = ours(event);
    if (active === undefined) return;
    // A release the page never heard, as over another view: the buttons are already up. A press
    // that moved nothing before it was none of a drag, wherever the pointer comes back.
    if (event.buttons === 0) {
      if (active.moved) goTo(active, event.clientX);
      end(true);
      return;
    }
    goTo(active, event.clientX);
    active.frame ??= requestAnimationFrame(() => {
      active.frame = undefined;
      flush(active);
    });
  };
  const release = (event: PointerEvent<HTMLElement>) => {
    const active = ours(event);
    if (active === undefined) return;
    goTo(active, event.clientX);
    end(true);
  };
  const lose = (event: PointerEvent<HTMLElement>) => {
    if (ours(event) !== undefined) end(false);
  };
  // A handle taken off the page mid-drag hears no lostpointercapture, so its going ends the drag.
  const ref = (node: HTMLElement | null) => (node === null ? undefined : () => end(false));
  return { begin, move, release, lose, ref, refresh };
}

export interface ResizeDrag extends DragHandlers {
  /** Gives the drag under way new bounds and draws it within them. */
  readonly refresh: (bounds: Bounds) => void;
}

/** A drag of an end edge, sized by what `start` reads when the pointer goes down. */
export function useResizeDrag(start: DragStart): ResizeDrag {
  // Made once, so a render in the middle of a drag keeps it.
  const [drag] = useState(createDrag);
  return {
    ref: drag.ref,
    onPointerDown: (event) => drag.begin(event, start),
    onPointerMove: drag.move,
    onPointerUp: drag.release,
    onPointerCancel: drag.lose,
    onLostPointerCapture: drag.lose,
    refresh: drag.refresh,
  };
}
