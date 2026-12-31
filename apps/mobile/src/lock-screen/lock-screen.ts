// The status on the phone's lock screen: when it comes, what it says and when it goes. The phone
// can start one only while the app is in front, and it goes on after the app left.
import {
  type Content,
  contentOf,
  type LockScreenWords,
} from "@applycalm/core/phone-link/lock-screen";
import type { Clock } from "../link/clock.ts";
import type { PhoneLink } from "../link/phone-link.ts";

/** How long after its last word the status says that it may be out of date. */
export const OLD_MS = 5 * 60_000;
/** Soon enough before that, while the computer still says that nothing changed. */
const RENEW_MS = 4 * 60_000;
/** How soon it is told again what it did not take. */
const AGAIN_MS = 10_000;
/** How long the system lets one follow what goes on. */
export const LASTS_MS = 8 * 60 * 60_000;

/** One status on the lock screen. `old` is when it begins to say that it may be out of date. */
export interface Status {
  readonly update: (content: Content, old: Date) => Promise<void>;
  readonly end: () => Promise<void>;
}

/** What the phone's system does with it. */
export interface Phone {
  /** Gives none where the person's settings do not let the app show any. */
  readonly start: (content: Content, old: Date) => Promise<Status | undefined>;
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
  #words: LockScreenWords | undefined;
  /** Whether the person wants it, once the app read their choices. */
  #wanted: boolean | undefined;
  /** What the lock screen was told last, as text. */
  #told: string | undefined;
  /** The one this run of the app started, which can still end it once the system no longer lists it. */
  #mine: { readonly status: Status; readonly at: number } | undefined;
  /** Whether the person took it away, which holds until all it showed is over. */
  #swiped = false;
  /** Until when the computer is known to have said nothing else. */
  #heard = 0;
  #open = false;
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

  readonly speaks = (words: LockScreenWords): void => {
    this.#words = words;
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
    if (this.#words === undefined || this.#wanted === undefined || view.state === "starting")
      return;
    const open = view.state === "paired" && view.connection === "open" && !view.old;
    if (open || this.#open) this.#heard = this.#parts.now();
    this.#open = open;
    if (view.state !== "paired" || !this.#wanted) return this.#end();
    const { waiting } = view;
    // A list that has not come yet says nothing about what stands on the lock screen.
    if (waiting === undefined) return;
    const content = contentOf({ ...view, waiting }, this.#words);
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
    const old = new Date(this.#heard + OLD_MS);
    const running = await phone.running();
    if (running.length > 0) {
      await Promise.all(running.map((status) => status.update(content, old)));
      return;
    }
    // Gone before its time, so it was not the system that ended it.
    if (this.#mine !== undefined && now() - this.#mine.at < LASTS_MS) this.#swiped = true;
    if (!open || this.#swiped) return;
    await this.#mine?.status.end();
    const status = await phone.start(content, old);
    this.#mine = status === undefined ? undefined : { status, at: now() };
    this.#refuses(status === undefined);
  }

  async #end(): Promise<void> {
    this.#stop();
    this.#swiped = false;
    this.#told = undefined;
    this.#refuses(false);
    const running = await this.#parts.phone.running();
    await Promise.all(running.map((status) => status.end()));
    if (running.length === 0) await this.#mine?.status.end();
    this.#mine = undefined;
  }

  #refuses(refused: boolean): void {
    if (this.#refused === refused) return;
    this.#refused = refused;
    for (const changed of this.#listeners) changed();
  }
}
