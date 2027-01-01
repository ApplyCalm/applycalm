// The stand-in for the phone's clock: what waits runs only when the test says its time is over.
import type { Clock } from "../../src/phone-side/clock.ts";

interface Waiting {
  readonly ms: number;
  readonly run: () => void;
}

export class TestClock implements Clock {
  waiting: Waiting[] = [];
  /** How many waits were ever asked for. A call asks for one at each address. */
  asked = 0;
  /** What the phone's steady count stands at. */
  count = 0;
  readonly steady = (): number => this.count;

  after(ms: number, run: () => void): () => void {
    const wait = { ms, run };
    this.waiting.push(wait);
    this.asked += 1;
    return () => {
      this.waiting = this.waiting.filter((other) => other !== wait);
    };
  }

  /** Ends every wait there is now, or only those of `ms`. */
  pass(ms?: number): void {
    const over = this.waiting.filter((wait) => ms === undefined || wait.ms === ms);
    this.waiting = this.waiting.filter((wait) => !over.includes(wait));
    for (const { run } of over) run();
  }
}
