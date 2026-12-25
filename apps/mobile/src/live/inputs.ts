// What the person's fingers sent to the page and has no answer yet. A tap goes once. The page's
// scrolling goes in one message at a time, each with everything the finger did since the one before.
import type { Became, FromWatcher } from "@applycalm/core/phone-link/live-tab";
import type { Shows } from "./fingers.ts";
import type { Point } from "./lie.ts";

type Input = Exclude<FromWatcher, { readonly type: "watch" | "unwatch" | "seen" }>;
/** An input without its number. */
type Bare<Kind extends Input["type"]> = Kind extends unknown
  ? Omit<Extract<Input, { readonly type: Kind }>, "id">
  : never;
/** What has an answer of its own: a letter, a key, a choice, or OK on a page's message. */
export type Asks = Bare<"text" | "key" | "choose" | "answerBox">;

/** Hears what became of an input, and whether a field has the text as it was typed. */
export type Answered = (became: Became, kept: boolean) => void;

interface Answer {
  readonly id: number;
  readonly became: Became;
  readonly kept?: false;
}

/** The furthest one message scrolls. */
const FURTHEST = 100_000;

interface Tools {
  readonly tell: (message: FromWatcher) => void;
  /** What became of the last tap. */
  readonly tapped: (became: Became) => void;
  /** The page took no more scrolling. */
  readonly stopped: () => void;
}

interface Scrolling {
  readonly on: Shows;
  readonly place: Point;
  readonly by: Point;
}

const whole = (far: number): number => Math.max(-FURTHEST, Math.min(FURTHEST, Math.trunc(far))) + 0;

export class Inputs {
  /** An answer names an input by its number alone, so no two screens may use the same one. */
  static #last = 0;
  readonly #tools: Tools;
  #tap: number | undefined;
  #scroll: number | undefined;
  #waiting: Scrolling | undefined;
  readonly #asked = new Map<number, Answered>();

  constructor(tools: Tools) {
    this.#tools = tools;
  }

  tap({ tab, number: picture }: Shows, { x, y }: Point): void {
    this.#tap = Inputs.#next();
    this.#tools.tell({ type: "tap", id: this.#tap, tab, picture, x, y });
  }

  /** Scrolls the page `on` shows, which is the newest picture of it. */
  scroll(on: Shows, place: Point, by: Point): void {
    const { x, y } = this.#waiting?.by ?? { x: 0, y: 0 };
    this.#waiting = { on, place, by: { x: x + by.x, y: y + by.y } };
    if (this.#scroll === undefined) this.#scrolls(this.#waiting);
  }

  /** Sends `input` once, whatever waits before it. */
  asks(input: Asks, answered: Answered): void {
    const id = Inputs.#next();
    this.#asked.set(id, answered);
    this.#tools.tell({ ...input, id });
  }

  answered({ id, became, kept }: Answer): void {
    if (id === this.#tap) {
      this.#tap = undefined;
      this.#tools.tapped(became);
    }
    const asked = this.#asked.get(id);
    this.#asked.delete(id);
    asked?.(became, kept !== false);
    if (id !== this.#scroll) return;
    this.#scroll = undefined;
    if (became === "sent" && this.#waiting !== undefined) this.#scrolls(this.#waiting);
    else if (became !== "sent") {
      this.#waiting = undefined;
      this.#tools.stopped();
    }
  }

  /** No answer comes any more. Says whether something the person pressed or typed had none. */
  forget(): boolean {
    const pressed = this.#tap !== undefined || this.#asked.size > 0;
    this.#asked.clear();
    this.#tap = undefined;
    this.#scroll = undefined;
    this.#waiting = undefined;
    return pressed;
  }

  static #next(): number {
    Inputs.#last += 1;
    return Inputs.#last;
  }

  #scrolls({ on, place, by }: Scrolling): void {
    const [byX, byY] = [whole(by.x), whole(by.y)];
    if (byX === 0 && byY === 0) return;
    // What is less than a pixel waits for more.
    this.#waiting = { on, place, by: { x: by.x - byX, y: by.y - byY } };
    this.#scroll = Inputs.#next();
    const { tab, number: picture, width, height } = on;
    const [x, y] = [Math.min(place.x, width - 1), Math.min(place.y, height - 1)];
    this.#tools.tell({ type: "scroll", id: this.#scroll, tab, picture, x, y, byX, byY });
  }
}
