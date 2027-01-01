// The status on the phone's lock screen: when it comes, what it says and when it goes. The phone
// can start one only while the app is in front, and it goes on after the app left. Then the computer
// can keep it up to date, through ApplyCalm's own server for a person who turned that on.
import {
  aboutOf,
  type Content,
  contentOf,
  type LockScreenWords,
  OLD_MS,
  RENEW_MS,
} from "@applycalm/core/phone-link/lock-screen";
import { type LockScreenTexts, wordsFrom } from "@applycalm/core/phone-link/lock-screen-texts";
import type { HandedLockScreen } from "@applycalm/core/phone-link/notices";
import type { Language } from "../languages.ts";
import type { Clock } from "@applycalm/core/phone-side/clock";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

/** How soon it is told again what it did not take. */
const AGAIN_MS = 10_000;
/** How long the system lets one follow what goes on. */
export const LASTS_MS = 8 * 60 * 60_000;

/** One status on the lock screen. `old` is when it begins to say that it may be out of date. */
export interface Status {
  /** What the system calls it. */
  readonly id: string;
  /** The address Apple gave it, once there is one. Only a build that knows ApplyCalm's own server
   * asks for it. */
  readonly token: () => Promise<string | null>;
  /** Hears each address it gets from now on. */
  readonly onToken: (heard: () => void) => () => void;
  readonly update: (content: Content, old: Date) => Promise<void>;
  readonly end: () => Promise<void>;
}

/** What the phone's system does with it. */
export interface Phone {
  /** What the drawing gets beside the words. */
  readonly looks: HandedLockScreen["looks"];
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

/** What the server and the computer need to keep the status up to date. */
export interface Standing {
  readonly token: string;
  readonly handed: HandedLockScreen;
}

export class LockScreen {
  readonly #parts: Parts;
  readonly #listeners = new Set<() => void>();
  readonly #hearers = new Set<() => void>();
  #words: LockScreenWords | undefined;
  #texts: LockScreenTexts | undefined;
  /** The status that stands now, and the end of hearing its address. */
  #stands: { readonly status: Status; readonly stops: () => void } | undefined;
  /** Whether the person wants it, once the app read their choices. */
  #wanted: boolean | undefined;
  /** What the lock screen was told last, as text. */
  #told: string | undefined;
  /** The one this run of the app started, which can still end it once the system no longer lists it. */
  #mine: { readonly status: Status; readonly at: number } | undefined;
  /** What it speaks of. */
  #about: readonly string[] = [];
  /** What it spoke of as it went, which the person can have swiped away. It stays away until all of
   * that is over. By then the computer can have ended it itself. */
  #swiped: readonly string[] | undefined;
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

  /** `heard` is called as another status stands there, or none, and as one gets another address. */
  readonly onStanding = (heard: () => void): (() => void) => {
    this.#hearers.add(heard);
    return () => this.#hearers.delete(heard);
  };

  /** The status that stands now, once Apple gave it an address. */
  readonly standing = async (): Promise<Standing | undefined> => {
    await this.#last;
    const [texts, status] = [this.#texts, this.#stands?.status];
    const token = await status?.token();
    if (texts === undefined || status === undefined || typeof token !== "string") return undefined;
    return { token, handed: { status: status.id, looks: this.#parts.phone.looks, texts } };
  };

  readonly speaks = (language: Language, texts: LockScreenTexts): void => {
    this.#texts = texts;
    this.#words = wordsFrom(language, texts);
    this.#changed();
  };

  readonly wanted = (wanted: boolean): void => {
    if (this.#wanted === wanted) return;
    this.#wanted = wanted;
    this.#changed();
  };

  /** The computer took off `status`, so nobody swiped that one away and another can start. */
  readonly tookOff = (status: string): void => {
    this.#last = this.#last.then(() => this.#forgets(status));
  };

  #forgets(status: string): void {
    if (this.#mine?.status.id !== status || this.#stands?.status.id === status) return;
    this.#mine = undefined;
    this.#swiped = undefined;
    this.#told = undefined;
    this.#changed();
  }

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
    if (waiting === undefined) return this.#follow((await this.#parts.phone.running())[0]);
    const applications = { ...view, waiting };
    const content = contentOf(applications, this.#words);
    if (content === undefined) return this.#end();
    const text = JSON.stringify({ content, open });
    if (text === this.#told) return;
    this.#stop();
    await this.#say(content, open, aboutOf(applications));
    this.#told = text;
    if (open) this.#tellsAgain(RENEW_MS);
  }

  async #say(content: Content, open: boolean, about: readonly string[]): Promise<void> {
    const { phone, now } = this.#parts;
    const old = new Date(this.#heard + OLD_MS);
    const running = await phone.running();
    if (running.length > 0) {
      this.#follow(running[0]);
      this.#about = about;
      await Promise.all(running.map((status) => status.update(content, old)));
      return;
    }
    this.#follow(undefined);
    // Gone before its time, so it was not the system that ended it.
    if (this.#mine !== undefined && now() - this.#mine.at < LASTS_MS) this.#swiped ??= this.#about;
    if (!open || about.some((one) => this.#swiped?.includes(one))) return;
    this.#swiped = undefined;
    await this.#mine?.status.end();
    const status = await phone.start(content, old);
    this.#mine = status === undefined ? undefined : { status, at: now() };
    this.#about = about;
    this.#follow(status);
    this.#refuses(status === undefined);
  }

  /** Hears where Apple reaches `status` from now on, which stands there in place of the one before. */
  #follow(status: Status | undefined): void {
    if (this.#stands?.status.id === status?.id) return;
    this.#stands?.stops();
    const tells = () => {
      for (const heard of this.#hearers) heard();
    };
    this.#stands = status && { status, stops: status.onToken(tells) };
    tells();
  }

  async #end(): Promise<void> {
    this.#stop();
    this.#swiped = undefined;
    this.#told = undefined;
    this.#follow(undefined);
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
