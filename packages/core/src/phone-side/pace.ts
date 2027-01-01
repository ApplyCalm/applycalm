// When the app calls a computer again that it lost.
import type { Clock } from "./clock.ts";

/** How long the app waits before each new call. The last one repeats. */
export const AGAIN_MS = [1000, 2000, 4000, 8000, 15_000] as const;
const LONGEST_MS = 15_000;

/** What holds for an app that stays connected for days, as one on a computer does. A phone's
 * connection ends each time the person leaves the app, so it needs none of this. */
export interface Stays {
  /** How often it looks for the direct way while it has the computer through the server. */
  readonly lookMs: number;
  /** After how long without the computer it calls less often, and how often then. */
  readonly restAfterMs: number;
  readonly restMs: number;
}

export class Pace {
  readonly #clock: Clock;
  readonly #stays: Stays | undefined;
  #failed = 0;
  /** Since when the computer is gone, and since when it was there before that. */
  #goneAt: number | undefined;
  #openedAt: number | undefined;
  #isFull = false;

  constructor(clock: Clock, stays?: Stays) {
    this.#clock = clock;
    this.#stays = stays;
  }

  /** The person is there, or the device woke up. */
  fresh(): void {
    this.#failed = 0;
    this.#goneAt = undefined;
    this.#isFull = false;
  }

  opened(): void {
    this.#failed = 0;
    this.#isFull = false;
    this.#openedAt ??= this.#clock.steady();
  }

  /** The server ends the call under way as it is full. */
  readonly full = (): void => {
    this.#isFull = true;
  };

  /** How long to wait now that a call is over. */
  next(): number {
    const isFull = this.#isFull;
    this.#isFull = false;
    const fast = AGAIN_MS[Math.min(this.#failed, AGAIN_MS.length - 1)] ?? LONGEST_MS;
    this.#failed += 1;
    if (this.#stays === undefined) return fast;
    const { restAfterMs, restMs } = this.#stays;
    const now = this.#clock.steady();
    const held = this.#openedAt === undefined ? undefined : now - this.#openedAt;
    this.#openedAt = undefined;
    // A full server can end each connection just after it opened.
    if (held !== undefined && (!isFull || held >= restAfterMs)) this.#goneAt = undefined;
    this.#goneAt ??= now;
    if (now - this.#goneAt >= restAfterMs) return restMs;
    return isFull ? LONGEST_MS : fast;
  }
}
