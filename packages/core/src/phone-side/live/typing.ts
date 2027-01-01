// What the person types with the phone's own keyboard, on its way into the field they tapped. It goes
// in as they type, and each part only once the page has the one before, so letters keep their order
// and the computer never has more of them waiting than it takes. It stays here until it is in.
import type { Became } from "../../phone-link/live-tab.ts";
import type { Answered } from "./inputs.ts";
import {
  afterEmptied,
  changeTo,
  type Emptied,
  type RemoteKey,
  START,
  type Strike,
  unitsOf,
} from "./typed.ts";

interface Does {
  readonly strikes: (strike: Strike, answered: Answered) => void;
  readonly changed: () => void;
  /** Some of what was typed is not in the page. The keyboard is closed by then. */
  readonly failed: (became: Became) => void;
}

/** What was typed before a key, a tap elsewhere in the page or the keyboard's end, and which. */
interface Step {
  readonly text: readonly string[];
  readonly next: RemoteKey | (() => void) | "ends";
}

/** Whether a step is more than the keyboard's end with nothing typed before it. */
const saysMore = ({ text, next }: Step) => text.length > 0 || next !== "ends";

export class Typing {
  readonly #does: Does;
  /** What the phone's field holds, or undefined while its keyboard is closed. */
  #value: string | undefined;
  /** How it begins, which the page has in its own way, so nothing of it can be put right there. */
  #fixed = START;
  /** What the page's field ends with of the rest. */
  #there: readonly string[] = [];
  #steps: readonly Step[] = [];
  /** How many strikes have no answer yet. Those of an earlier round get none here. */
  #way = 0;
  /** Whether those are part of a text, and no key the person pressed. */
  #text = false;
  /** How many of them are keys, after each of which comes the word of the place it led to. */
  #keys = 0;
  #round = 0;
  /** What the person types waits for the answer to their tap, and then for the word of its place. */
  #tap: "asked" | "sent" | undefined;
  /** Whether that tap was a click of a person at a computer. */
  #ownKeys = false;
  /** Whether that click did not go in, so a key would press what the person left with it. */
  #astray = false;
  /** Whether the person tapped or chose something since the keyboard closed. Nothing else opens it. */
  #may = false;
  /** Who waits until all that was typed is in, or can go in no more. */
  #rested: (() => void)[] = [];

  constructor(does: Does) {
    this.#does = does;
  }

  get value(): string | undefined {
    return this.#value;
  }

  /** Whether the last tap or key has no answer yet, so what the page says of a field is of a place
   * the person was at before. */
  get leading(): boolean {
    return this.#tap === "asked" || this.#keys > 0;
  }

  /** The place the person tapped takes text. */
  opens(): void {
    this.#tap = undefined;
    if (this.#value === undefined && this.#may) {
      this.#value = START;
      this.#fixed = START;
      this.#does.changed();
    }
    this.#goes();
  }

  /** The person chose from a list of the page, which can put the focus in a field. */
  chose(): void {
    this.#may = true;
  }

  /** The phone's field holds `now`. `emptied` comes while an iPhone may have emptied it. */
  types(now: string, emptied?: Emptied): void {
    if (this.#value === undefined || now === this.#value) return;
    // The iPhone tells of that on its own, and then of what the person typed.
    if (now === "" && emptied !== undefined && emptied.key !== "Backspace") return;
    const value =
      emptied !== undefined && !now.startsWith(START) ? afterEmptied(this.#value, now) : now;
    // An empty field had all it held taken out at once, and with nothing typed, one mark of the page.
    if (value === "" && this.#value === START) return this.strikes("Backspace");
    const before = this.#value;
    this.#value = value.startsWith(START) ? value : START + value;
    // Only a keyboard with keys of its own has this one.
    if (value === `${before}\t`) {
      this.#value = before;
      return this.strikes("Tab");
    }
    if (!this.#value.startsWith(this.#fixed)) this.#unfixes(before, this.#value);
    this.#does.changed();
    this.#goes();
  }

  /** The person pressed `key`, after what they typed until now. */
  strikes(key: RemoteKey): void {
    if (this.#value !== undefined) this.#cuts(key, START);
  }

  /** The same on a computer, whose keys reach the page also while its focus takes no text. What the
   * person types after Tab waits for the word of its place. Says whether the key goes in, as only Tab
   * does after a click that did not. */
  keys(key: RemoteKey): boolean {
    const leads = key === "Tab";
    if (this.#astray && !leads) return false;
    this.#astray = false;
    this.#may = true;
    this.#cuts(key, leads ? START : this.#value && START);
    return true;
  }

  /** The person tapped elsewhere in the page. `goes` sends the tap, once all they typed is in. With
   * `ownKeys` they can type at once, and it waits for the word of the place they tapped. */
  taps(goes: () => void, ownKeys = false): void {
    this.#may = true;
    this.#astray = false;
    this.#ownKeys = ownKeys;
    const idle = this.#value === undefined && this.#way === 0 && this.#steps.length === 0;
    if (idle && !ownKeys && this.#tap === undefined) goes();
    else this.#cuts(goes, ownKeys ? START : this.#value && START);
  }

  /** What became of the last tap. One that went wrong while the keyboard was open closes it, as the
   * person would else type on in the field before. */
  tapped(sent: boolean): void {
    if (this.#tap !== "asked") return;
    this.#astray = this.#ownKeys && !sent;
    if (sent) this.#tap = "sent";
    else this.ends();
  }

  /** The person closed the keyboard. */
  closes(): void {
    if (this.#value === undefined) return;
    this.#may = false;
    this.#cuts("ends", undefined);
  }

  /** Runs `then` once nothing the person typed is on its way any more. */
  whenAtRest(then: () => void): void {
    this.#rested.push(then);
    this.#goes();
  }

  /** The focus takes no text. A tap that is on its way can still open the keyboard. Says whether
   * something the person typed has no place to go. */
  shuts(): boolean {
    if (this.#tap === "sent") {
      const at = this.#steps.findIndex((step) => this.#goesOn(step));
      if (at >= 0) return this.#skipsTo(at);
      // A page's message that the tap opened took the focus, which closes the keyboard too.
      this.#steps = this.#steps.filter(saysMore);
    }
    const may = this.#may && this.#value === undefined && this.#tap === undefined;
    const lost = this.ends();
    this.#may = may;
    return lost;
  }

  /** Nothing more can go in. Says whether some of what the person typed may not be in the page. */
  ends(): boolean {
    const typed = this.#typed().join("") !== this.#there.join("");
    const lost = typed || this.#steps.length > 0 || (this.#way > 0 && this.#text);
    this.#round += 1;
    this.#way = 0;
    this.#keys = 0;
    // It can hold a part of a password.
    this.#fixed = START;
    this.#there = [];
    this.#steps = [];
    this.#tap = undefined;
    this.#may = false;
    if (this.#value !== undefined) {
      this.#value = undefined;
      this.#does.changed();
    }
    this.#rests();
    return lost;
  }

  /** Whether `next` needs no field: a tap elsewhere or, at a computer, a key. */
  #goesOn({ next }: Step): boolean {
    return typeof next === "function" || (this.#ownKeys && next !== "ends");
  }

  /** Leaves out what was typed for the place tapped last, and goes on with the step at `at`. Says
   * whether that was anything. */
  #skipsTo(at: number): boolean {
    const [next, ...later] = this.#steps.slice(at);
    if (next === undefined) return false;
    const lost = next.text.length > 0 || this.#steps.slice(0, at).some(saysMore);
    this.#steps = [{ ...next, text: [] }, ...later];
    this.#tap = undefined;
    this.#goes();
    return lost;
  }

  #typed(): readonly string[] {
    return unitsOf(this.#value?.slice(this.#fixed.length) ?? "");
  }

  /** The field went from `before` to `value`, which changes what the page has in its own way. One
   * Backspace is all that is safe there, and the person sees what it took. */
  #unfixes(before: string, value: string): void {
    const rest = before.slice(this.#fixed.length);
    const most = unitsOf(this.#fixed).length;
    if (this.#fixed.startsWith(value)) {
      this.#steps = [...this.#steps, { text: [], next: "Backspace" }];
      this.#fixed = value;
    } else if (value.endsWith(rest)) this.#fixed = value.slice(0, value.length - rest.length);
    else this.#fixed = unitsOf(value).slice(0, most).join("");
  }

  /** The field does not end with what went in last, so it counts as no text to put right. */
  #fixes(): void {
    const { length } = this.#there;
    this.#there = [];
    const [step, ...later] = this.#steps;
    if (step === undefined) this.#fixed += this.#typed().slice(0, length).join("");
    else this.#steps = [{ ...step, text: step.text.slice(length) }, ...later];
  }

  /** What was typed until now goes in, and then what `next` says. The field begins anew. */
  #cuts(next: Step["next"], value: string | undefined): void {
    this.#steps = [...this.#steps, { text: this.#typed(), next }];
    this.#value = value;
    this.#fixed = START;
    this.#does.changed();
    this.#goes();
  }

  /** Sends the next part of what the person did, once the page has the one before. */
  #goes(): void {
    if (this.#way > 0 || this.#tap !== undefined) return;
    const [step, ...later] = this.#steps;
    const { strikes, there } = changeTo(this.#there, step?.text ?? this.#typed());
    this.#there = there;
    this.#text = strikes.length > 0;
    if (this.#text) return this.#sends(strikes);
    if (step === undefined) return this.#rests();
    this.#steps = later;
    this.#there = [];
    if (step.next === "ends") return this.#goes();
    if (typeof step.next === "string") return this.#sends([{ type: "key", key: step.next }]);
    this.#tap = "asked";
    step.next();
  }

  #rests(): void {
    for (const then of this.#rested.splice(0)) then();
  }

  #sends(strikes: readonly Strike[]): void {
    const round = this.#round;
    this.#way += strikes.length;
    this.#keys += strikes.filter(({ type }) => type === "key").length;
    for (const strike of strikes)
      this.#does.strikes(strike, (became, kept) => {
        if (round !== this.#round) return;
        this.#way -= 1;
        if (strike.type === "key") this.#keys -= 1;
        if (!kept) this.#fixes();
        if (became === "sent") return this.#goes();
        this.ends();
        this.#does.failed(became);
      });
  }
}
