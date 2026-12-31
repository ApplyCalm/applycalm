// How old the words of a phone can be that reached this computer through ApplyCalm's own server
// (ARCHITECTURE §8). The server can neither read nor change them, but it could hold them back, such
// as a press on Submit. So the computer counts, the phone says each number back at once, and the
// channel keeps their order: whatever comes after number 5 was said after 5 left the computer.

/** How often a number leaves, one at a time. */
export const BEAT_MS = 5000;
/** The age from which a phone's words do nothing any more. An answer may take seven seconds. */
export const FRESH_MS = 15_000;
/** The age from which the phone counts as gone, so it holds no tab and gets notifications again. */
export const GONE_MS = 30_000;

/** A moment by both clocks. One stops while the computer sleeps, and a person can set the other. */
interface Moment {
  readonly wall: number;
  readonly steady: number;
}

const now = (): Moment => ({ wall: Date.now(), steady: performance.now() });
const since = ({ wall, steady }: Moment): number =>
  Math.max(Date.now() - wall, performance.now() - steady);

interface BeatsOptions {
  readonly say: (number: number) => void;
  readonly gone: () => void;
}

export class Beats {
  readonly #options: BeatsOptions;
  #number = 0;
  /** When the number under way left, until the phone says it back. */
  #left: Moment | undefined;
  /** When the last number that came back had left. The keys of the connection are newer than this
   * first moment, so the phone's first words are too. */
  #answered = now();
  #timer: NodeJS.Timeout | undefined;

  constructor(options: BeatsOptions) {
    this.#options = options;
  }

  /** Counts from now on, once the phone may hear it. */
  start(): void {
    this.#timer = setInterval(() => this.#look(), BEAT_MS);
  }

  end(): void {
    clearInterval(this.#timer);
  }

  /** Whether what the phone says now is new enough to do something. */
  get fresh(): boolean {
    return since(this.#answered) < FRESH_MS;
  }

  /** The phone said `number` back. */
  heard(number: number): void {
    if (this.#left === undefined || number !== this.#number) return;
    this.#answered = this.#left;
    this.#left = undefined;
    if (since(this.#answered) >= BEAT_MS) this.#next();
  }

  #look(): void {
    if (since(this.#answered) >= GONE_MS) this.#options.gone();
    else if (this.#left === undefined) this.#next();
  }

  #next(): void {
    this.#number += 1;
    this.#left = now();
    this.#options.say(this.#number);
  }
}
