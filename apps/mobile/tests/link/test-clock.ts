// The stand-in for the phone's clock: what waits runs only when the test says its time is over.
import type { Clock } from "../../src/link/clock.ts";

interface Waiting {
  readonly ms: number;
  readonly run: () => void;
}

export class TestClock implements Clock {
  waiting: Waiting[] = [];
  /** How many waits were ever asked for. A call asks for one at each address. */
  asked = 0;

  after(ms: number, run: () => void): () => void {
    const wait = { ms, run };
    this.waiting.push(wait);
    this.asked += 1;
    return () => {
      this.waiting = this.waiting.filter((other) => other !== wait);
    };
  }

  /** Ends every wait there is now. */
  pass(): void {
    const over = this.waiting;
    this.waiting = [];
    for (const { run } of over) run();
  }
}
