// The wheel over the rail scrolls the feed under it, as T3 Code's timelineMinimapWheel.ts: at once
// for a trackpad and under reduced motion, and in a short glide for a mouse wheel's notch.
import { lessMotion } from "../choices.ts";
const GLIDE_MS = 150;
// A trackpad's wheelDeltaY is its deltaY once or three times over. A mouse wheel's is not.
const PRECISE_RATIOS = [1, 3];
const LINE_PX = 16;

interface Glide {
  from: number;
  to: number;
  readonly start: number;
  written: number;
  frame: number;
  readonly interruptions: AbortController;
}

const glides = new WeakMap<HTMLElement, Glide>();

function precise(event: WheelEvent): boolean {
  if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return false;
  const old: unknown = Reflect.get(event, "wheelDeltaY");
  if (typeof old !== "number") return true;
  return PRECISE_RATIOS.some((ratio) => Math.abs(old + ratio * event.deltaY) < 1);
}

function stopGlide(feed: HTMLElement): Glide | undefined {
  const glide = glides.get(feed);
  if (glide === undefined) return undefined;
  cancelAnimationFrame(glide.frame);
  glide.interruptions.abort();
  glides.delete(feed);
  return glide;
}

/** One frame of a glide: the feed's place by now, eased out, kept on what moved under it. */
function step(feed: HTMLElement, glide: Glide, time: number): void {
  if (!feed.isConnected) {
    stopGlide(feed);
    return;
  }
  const drift = feed.scrollTop - glide.written;
  glide.from += drift;
  glide.to += drift;
  const done = Math.min(1, Math.max(0, (time - glide.start) / GLIDE_MS));
  feed.scrollTop = glide.from + (glide.to - glide.from) * (1 - (1 - done) ** 3);
  glide.written = feed.scrollTop;
  if (done < 1) glide.frame = requestAnimationFrame((next) => step(feed, glide, next));
  else stopGlide(feed);
}

function glideBy(feed: HTMLElement, distance: number): void {
  const before = stopGlide(feed);
  const top = feed.scrollTop;
  // A notch that comes during a glide adds to where that glide was going.
  const base = before === undefined ? top : before.to + top - before.written;
  const glide: Glide = {
    from: top,
    to: Math.max(0, Math.min(feed.scrollHeight - feed.clientHeight, base + distance)),
    start: performance.now(),
    written: top,
    frame: 0,
    interruptions: new AbortController(),
  };
  // A press or a key is the person's, and the feed stops for it.
  for (const type of ["pointerdown", "keydown"]) {
    addEventListener(type, () => stopGlide(feed), {
      capture: true,
      signal: glide.interruptions.signal,
    });
  }
  glide.frame = requestAnimationFrame((time) => step(feed, glide, time));
  glides.set(feed, glide);
}

function pixelsOf(event: WheelEvent, feed: HTMLElement): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * LINE_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * feed.clientHeight;
  return event.deltaY;
}

/** Scrolls `feed` by a wheel that turned over the rail. A zoom and a sideways wheel are left. */
export function wheelToFeed(event: WheelEvent, feed: HTMLElement): void {
  const sideways = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
  if (event.defaultPrevented || event.ctrlKey || event.deltaY === 0 || sideways) return;
  event.preventDefault();
  const distance = pixelsOf(event, feed);
  if (precise(event) || lessMotion()) {
    stopGlide(feed);
    feed.scrollBy({ top: distance });
    return;
  }
  glideBy(feed, distance);
}
