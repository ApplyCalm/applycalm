// The fingers on the picture of a page: one that lifts where it landed taps, one that moves scrolls
// the page, and two zoom the picture alone. How far a finger may slip is T3 Code's
// (features/browser/preview-stream.browser.ts), and how a page slows down is an iPhone's.
import type { Picture } from "../../phone-link/live-tab.ts";
import type { Clock } from "../clock.ts";
import {
  type Lie,
  moved,
  type Pinch,
  pinched,
  placeAt,
  type Point,
  scaleOf,
  showing,
  type Size,
  WHOLE,
  within,
} from "./lie.ts";

/** A finger that moved less than this is still a tap. */
const SLIPS = 8;
/** The pace of a finger is that of its last moments, and one that rested so long has none. */
const PACE_MS = 100;
const RESTED_MS = 50;
/** How long a page takes to lose about two thirds of its pace. */
const SLOWS_MS = 500;
/** The least pace the page goes on at, in pixels of the screen for each millisecond. */
const LEAST_PACE = 0.05;
const FRAME_MS = 16;

/** One finger, by its place in the picture's room. */
export interface Finger extends Point {
  readonly id: number;
}

/** What a picture shows, as far as the fingers on it need to know. */
export type Shows = Pick<Picture, "number" | "tab" | "document" | "width" | "height">;

interface Tools {
  readonly clock: Clock;
  readonly now: () => number;
}

interface Does {
  /** The person tapped `place` of the page on `picture`, the one before them as the finger landed. */
  readonly tap: (picture: Shows, place: Point) => void;
  /** Scrolls what lies at `place` of the page `picture` shows, down and to the end for more than 0. */
  readonly scroll: (picture: Shows, place: Point, by: Point) => void;
}

/** Where a finger landed, and on what. */
interface Landed {
  readonly at: Finger;
  readonly picture: Shows;
  readonly place: Point | undefined;
}

type Doing =
  | { readonly as: "nothing" }
  | ({ readonly as: "lands"; readonly stopped: boolean } & Landed)
  | ({ readonly as: "drags" } & Landed)
  | { readonly as: "pinches"; readonly ids: string; readonly lie: Lie; readonly from: Pinch };

/** What fingers still on the picture do once a pinch or a tap of theirs is over. */
const NOTHING: Doing = { as: "nothing" };

const between = (one: Point, other: Point): Pinch => ({
  centre: { x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 },
  apart: Math.hypot(one.x - other.x, one.y - other.y),
});

const less = (one: Point, other: Point): Point => ({ x: one.x - other.x, y: one.y - other.y });

export class Fingers {
  readonly #tools: Tools;
  readonly #does: Does;
  readonly #listeners = new Set<() => void>();
  #lie = WHOLE;
  #room: Size | undefined;
  #picture: Shows | undefined;
  #doing: Doing | undefined;
  /** Where the finger that drags was in its last moments. */
  #trail: { readonly at: Point; readonly time: number }[] = [];
  #stop: (() => void) | undefined;
  /** The place of the page that stays in view as the keyboard takes its room. */
  #kept: Point | undefined;

  constructor(tools: Tools, does: Does) {
    this.#tools = tools;
    this.#does = does;
  }

  /** How the picture lies in its room now. */
  readonly lie = (): Lie => this.#lie;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The room of the picture on the screen. */
  sized(room: Size): void {
    this.#room = room;
    const [picture, kept] = [this.#picture, this.#kept];
    this.#lies(kept && picture ? showing(this.#lie, kept, room, picture) : this.#lie);
  }

  /** Keeps `place` of the page in view as the room changes, until the person moves the picture. */
  keeps(place: Point | undefined): void {
    this.#kept = place;
    if (this.#room !== undefined) this.sized(this.#room);
  }

  /** Goes twice as close to the middle of what is in view, or to the field the person types in, and
   * back to the whole picture. */
  zooms(): void {
    const room = this.#room;
    if (room === undefined) return;
    this.halt();
    const [lie, kept, picture] = [this.#lie, this.#kept, this.#picture];
    const centre = { x: room.width / 2, y: room.height / 2 };
    const scale = picture ? scaleOf(lie, room, picture) : 1;
    const to = kept ? { x: lie.x + kept.x * scale, y: lie.y + kept.y * scale } : centre;
    const closer = pinched(lie, { centre: to, apart: 1 }, { centre, apart: 2 });
    this.#lies(lie.zoom > 1 ? WHOLE : closer);
    this.sized(room);
  }

  /** The picture before the person. One of another page lies whole again. */
  shows(picture: Shows | undefined): void {
    const before = this.#picture;
    this.#picture = picture;
    const samePage = before?.tab === picture?.tab && before?.document === picture?.document;
    if (!samePage) {
      this.halt();
      this.#kept = undefined;
    }
    this.#lies(samePage && before?.width === picture?.width ? this.#lie : WHOLE);
  }

  /** Every finger on the picture now, at `time`, each time one lands, moves or lifts. */
  touches(fingers: readonly Finger[], time: number): void {
    const [first, second] = fingers;
    if (first === undefined) this.#lifts(time);
    else if (second !== undefined) this.#pinches(first, second);
    else if (this.#doing === undefined) this.#lands(first, time);
    else this.#goes(this.#doing, first, time);
  }

  /** A computer's wheel or trackpad over the picture at `at`, which goes `by` down and to the end. */
  wheel(at: Point, by: Point): void {
    const [room, picture] = [this.#room, this.#picture];
    if (!room || !picture) return;
    this.halt();
    this.#moves({ picture, place: placeAt(at, this.#lie, room, picture) }, { x: -by.x, y: -by.y });
  }

  /** The phone took the touch for itself, as for its way back. */
  cancel(): void {
    this.#doing = undefined;
    this.halt();
  }

  /** Stops a page that still moves after the finger left it. */
  halt(): void {
    this.#stop?.();
    this.#stop = undefined;
  }

  #lies(lie: Lie): void {
    const [room, picture, before] = [this.#room, this.#picture, this.#lie];
    this.#lie = room && picture ? within(lie, room, picture) : WHOLE;
    const { zoom, x, y } = this.#lie;
    if (zoom === before.zoom && x === before.x && y === before.y) return;
    for (const changed of this.#listeners) changed();
  }

  #lands(at: Finger, time: number): void {
    const stopped = this.#stop !== undefined;
    this.halt();
    const [room, picture] = [this.#room, this.#picture];
    this.#trail = [{ at, time }];
    this.#doing =
      room && picture
        ? { as: "lands", stopped, at, picture, place: placeAt(at, this.#lie, room, picture) }
        : NOTHING;
  }

  #goes(doing: Doing, to: Finger, time: number): void {
    if (doing.as === "pinches") this.#doing = NOTHING;
    if (doing.as !== "lands" && doing.as !== "drags") return;
    if (doing.at.id !== to.id) {
      this.#doing = NOTHING;
      return;
    }
    const slipped = Math.hypot(to.x - doing.at.x, to.y - doing.at.y);
    if (doing.as === "lands" && slipped < SLIPS) return;
    this.#doing = { ...doing, as: "drags" };
    this.#kept = undefined;
    const last = this.#trail.at(-1)?.at ?? doing.at;
    this.#trail = [...this.#trail.filter((past) => time - past.time <= PACE_MS), { at: to, time }];
    this.#moves(doing, less(to, last));
  }

  #pinches(one: Finger, other: Finger): void {
    this.halt();
    this.#kept = undefined;
    const ids = `${one.id} ${other.id}`;
    const now = between(one, other);
    const doing = this.#doing;
    if (doing?.as === "pinches" && doing.ids === ids)
      this.#lies(pinched(doing.lie, doing.from, now));
    else this.#doing = { as: "pinches", ids, lie: this.#lie, from: now };
  }

  #lifts(time: number): void {
    const doing = this.#doing;
    this.#doing = undefined;
    if (doing?.as === "drags") this.#goesOn(doing, time);
    // A finger that stopped the page pressed nothing on it.
    if (doing?.as === "lands" && !doing.stopped && doing.place !== undefined)
      this.#does.tap(doing.picture, doing.place);
  }

  /** Moves the picture under the finger, and the page by what is past the picture's edge. */
  #moves({ picture: on, place }: Omit<Landed, "at">, by: Point): void {
    const [room, picture] = [this.#room, this.#picture];
    if (!room || !picture || picture.tab !== on.tab || picture.document !== on.document) return;
    const { lie, rest } = moved(this.#lie, by, room, picture);
    const scale = scaleOf(lie, room, picture);
    this.#lies(lie);
    if (place !== undefined && (rest.x !== 0 || rest.y !== 0))
      this.#does.scroll(on, place, { x: -rest.x / scale + 0, y: -rest.y / scale + 0 });
  }

  /** The page goes on at the pace of a finger that lifted at `time`, slower and slower. */
  #goesOn(landed: Landed, time: number): void {
    const recent = this.#trail.filter((past) => time - past.time <= PACE_MS);
    const [first, last] = [recent[0], recent.at(-1)];
    if (first === undefined || last === undefined || time - last.time > RESTED_MS) return;
    const way = less(last.at, first.at);
    const took = Math.max(last.time - first.time, 1);
    const pace = Math.hypot(way.x, way.y) / took;
    const began = this.#tools.now();
    let gone = 0;
    const step = () => {
      const left = Math.exp((began - this.#tools.now()) / SLOWS_MS);
      const now = SLOWS_MS * (1 - left);
      const by = (now - gone) / took;
      gone = now;
      this.#stop = undefined;
      // It is set first, as what the page answers can stop it.
      if (pace * left >= LEAST_PACE) this.#stop = this.#tools.clock.after(FRAME_MS, step);
      this.#moves(landed, { x: way.x * by, y: way.y * by });
    };
    if (pace >= LEAST_PACE) this.#stop = this.#tools.clock.after(FRAME_MS, step);
  }
}
