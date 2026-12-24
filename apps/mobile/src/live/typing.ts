// What the person types with the phone's own keyboard, on its way into the field they tapped. It goes
// in as they type, and each part only once the page has the one before, so letters keep their order.
// It stays here until a key, a tap or the keyboard's end, and nowhere longer.
import type { Became } from "@applycalm/core/phone-link/live-tab";
import { changeTo, type RemoteKey, START, type Strike, unitsOf } from "./typed.ts";

interface Does {
  readonly strikes: (strike: Strike, answered: (became: Became) => void) => void;
  readonly changed: () => void;
  /** Some of what was typed is not in the page. The keyboard is closed by then. */
  readonly failed: (became: Became) => void;
}

/** What was typed before a key, and that key. */
interface Step {
  readonly text: readonly string[];
  readonly key: RemoteKey;
}

export class Typing {
  readonly #does: Does;
  /** What the phone's field holds, or undefined while its keyboard is closed. */
  #value: string | undefined;
  /** What the page's field ends with of it. */
  #there: readonly string[] = [];
  #steps: readonly Step[] = [];
  /** How many strikes have no answer yet. Those of an earlier round get none here. */
  #way = 0;
  #round = 0;

  constructor(does: Does) {
    this.#does = does;
  }

  get value(): string | undefined {
    return this.#value;
  }

  /** The place the person tapped takes text. */
  opens(): void {
    if (this.#value !== undefined) return;
    this.#value = START;
    this.#does.changed();
  }

  /** The phone's field holds `value` now. */
  types(value: string): void {
    if (this.#value === undefined || value === this.#value) return;
    if (value === "") return this.strikes("Backspace");
    const before = this.#value;
    this.#value = value.startsWith(START) ? value : START + value;
    // Only a keyboard with keys of its own has this one.
    if (value === `${before}\t`) {
      this.#value = before;
      return this.strikes("Tab");
    }
    this.#does.changed();
    this.#goes();
  }

  /** The person pressed `key`, after what they typed until now. */
  strikes(key: RemoteKey): void {
    if (this.#value === undefined) return;
    this.#steps = [...this.#steps, { text: this.#typed(), key }];
    this.#value = START;
    this.#does.changed();
    this.#goes();
  }

  /** The person goes on elsewhere in the page. What they typed goes in first. */
  moves(): void {
    while (this.#next());
    this.#there = [];
    if (this.#value === undefined || this.#value === START) return;
    this.#value = START;
    this.#does.changed();
  }

  /** The person closed the keyboard. */
  closes(): void {
    if (this.#value === undefined) return;
    this.moves();
    this.#value = undefined;
    this.#does.changed();
  }

  /** Nothing more can go in. */
  ends(): void {
    this.#round += 1;
    this.#way = 0;
    this.#there = [];
    this.#steps = [];
    if (this.#value === undefined) return;
    this.#value = undefined;
    this.#does.changed();
  }

  #typed(): readonly string[] {
    return unitsOf(this.#value?.slice(START.length) ?? "");
  }

  #goes(): void {
    if (this.#way === 0) this.#next();
  }

  /** Sends the next part of what the person typed, and says whether there was one. */
  #next(): boolean {
    const [step, ...later] = this.#steps;
    const { strikes, there } = changeTo(this.#there, step?.text ?? this.#typed());
    this.#there = there;
    if (strikes.length > 0) this.#sends(strikes);
    else if (step !== undefined) {
      this.#steps = later;
      this.#there = [];
      this.#sends([{ type: "key", key: step.key }]);
    }
    return strikes.length > 0 || step !== undefined;
  }

  #sends(strikes: readonly Strike[]): void {
    const round = this.#round;
    this.#way += strikes.length;
    for (const strike of strikes)
      this.#does.strikes(strike, (became) => {
        if (round !== this.#round) return;
        this.#way -= 1;
        if (became === "sent") return this.#goes();
        this.ends();
        this.#does.failed(became);
      });
  }
}
