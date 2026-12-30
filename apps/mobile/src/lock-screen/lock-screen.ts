// The status on the phone's lock screen: when it comes, what it says and when it goes. The phone
// can start one only while the app is in front, and it goes on after the app left.
import type { Clock } from "../link/clock.ts";
import type { PhoneLink } from "../link/phone-link.ts";
import { type Content, contentOf, type Speech } from "./content.ts";

/** How long after its last word the status says that it may be out of date. */
export const OLD_MS = 5 * 60_000;
/** Soon enough before that, while the computer still says that nothing changed. */
const RENEW_MS = 4 * 60_000;
/** How soon it is told again what it did not take. */
const AGAIN_MS = 10_000;
/** How long the system lets one follow what goes on. */
export const LASTS_MS = 8 * 60 * 60_000;

/** One status on the lock screen. `old` is when it begins to say that it may be out of date. */
interface Status {
  readonly update: (content: Content, old: Date) => Promise<void>;
  readonly end: () => Promise<void>;
}

/** What the phone's system does with it. */
export interface Phone {
  /** Gives false where the person's settings do not let the app show any. */
  readonly start: (content: Content, old: Date) => Promise<boolean>;
  readonly running: () => Promise<readonly Status[]>;
}

interface Parts {
  readonly link: Pick<PhoneLink, "view" | "listen">;
  readonly clock: Clock;
  readonly phone: Phone;
  readonly now: () => number;
}

export class LockScreen {
  readonly #parts: Parts;
  readonly #listeners = new Set<() => void>();
  #speech: Speech | undefined;
  /** Whether the person wants it, once the app read their choices. */
  #wanted: boolean | undefined;
  /** What the lock screen was told last, as text. */
  #told: string | undefined;
  /** When one was started for what goes on now. One that is gone before its time was swiped away. */
  #started: number | undefined;
  #refused = false;
  #stop: () => void = () => undefined;
  /** What the phone does with it now. The next change waits, so the last one counts. */
  #last: Promise<void> = Promise.resolve();

  constructor(parts: Parts) {
    this.#parts = parts;
    parts.link.listen(() => this.#changed());
  }

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** Whether the phone's own settings keep the app from showing one. Settings says how to allow it. */
  readonly refused = (): boolean => this.#refused;

  /** Ends once the lock screen shows what was known when this was asked. */
  readonly settled = (): Promise<void> => this.#last;

  readonly speaks = (speech: Speech): void => {
    this.#speech = speech;
    this.#changed();
  };

  readonly wanted = (wanted: boolean): void => {
    if (this.#wanted === wanted) return;
    this.#wanted = wanted;
    this.#changed();
  };

  #changed(): void {
    // The status can go while it is told something. It names employers, so it is not left as it is.
    this.#last = this.#last.then(() => this.#show()).catch(() => this.#tellsAgain(AGAIN_MS));
  }

  /** Tells it all after `ms`, also what it was told already. */
  #tellsAgain(ms: number): void {
    this.#stop();
    this.#stop = this.#parts.clock.after(ms, () => {
      this.#told = undefined;
      this.#changed();
    });
  }

  async #show(): Promise<void> {
    const view = this.#parts.link.view();
    if (this.#speech === undefined || this.#wanted === undefined || view.state === "starting")
      return;
    const open = view.state === "paired" && view.connection === "open" && !view.old;
    const content = this.#wanted ? contentOf(view, this.#speech) : undefined;
    // A list that has not come yet says nothing about what stands on the lock screen.
    if (view.state === "paired" && view.waiting === undefined && this.#wanted) return;
    if (content === undefined) return this.#end();
    const text = JSON.stringify({ content, open });
    if (text === this.#told) return;
    this.#stop();
    await this.#say(content, open);
    this.#told = text;
    if (open) this.#tellsAgain(RENEW_MS);
  }

  async #say(content: Content, open: boolean): Promise<void> {
    const { phone, now } = this.#parts;
    const old = new Date(now() + OLD_MS);
    const running = await phone.running();
    const swiped = this.#started !== undefined && now() - this.#started < LASTS_MS;
    if (running.length > 0) {
      this.#started ??= now();
      await Promise.all(running.map((status) => status.update(content, old)));
    } else if (open && !swiped) {
      const starts = await phone.start(content, old);
      this.#started = starts ? now() : undefined;
      this.#refuses(!starts);
    }
  }

  async #end(): Promise<void> {
    this.#stop();
    this.#started = undefined;
    this.#told = undefined;
    this.#refuses(false);
    const running = await this.#parts.phone.running();
    await Promise.all(running.map((status) => status.end()));
  }

  #refuses(refused: boolean): void {
    if (this.#refused === refused) return;
    this.#refused = refused;
    for (const changed of this.#listeners) changed();
  }
}
