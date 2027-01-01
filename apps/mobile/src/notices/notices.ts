// Notifications while the app is closed (docs/ARCHITECTURE.md §8). Once the person turns them on,
// the phone registers at ApplyCalm's own server and hands its computer a way to itself there.
import { NoticesSet, NoticesWay } from "@applycalm/core/phone-link/notices";
import { Option, Schema } from "effect";
import type { Language } from "../languages.ts";
import type { Clock } from "@applycalm/core/phone-side/clock";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import type { LockScreen } from "../lock-screen/lock-screen.ts";
import { type PlaceParts, ServerPlace } from "./server-place.ts";
import type { Missed } from "./server.ts";

/** How long the system has to give the app's address. Without internet it gives no answer. */
export const TOKEN_MS = 15_000;

export interface Asking {
  /** What Android's settings call the app's notifications, in the app's language. */
  readonly name: string;
  /** Whether the person just turned them on, so that a question of the phone fits. */
  readonly now: boolean;
}

/** The address that Apple or Google gave this app on this phone, or why there is none. */
type Address = { readonly at: string } | "systemAway" | "noGoogle";

/** What the phone's system does with notifications. */
export interface System {
  /** Whether it shows them. It can ask the person first. */
  readonly allows: (asking: Asking) => Promise<boolean>;
  readonly address: () => Promise<Address>;
  /** Takes away those it still shows. */
  readonly clears: () => Promise<void>;
}

export type NoticesShown =
  /** Not known yet, as the app just started. */
  | "starting"
  | "off"
  /** Off, and the server still has to delete the phone. */
  | "leaving"
  /** The person asked to try that again. */
  | "deleting"
  /** This app is too old to have the server do it. */
  | "updateToLeave"
  | "working"
  | "on"
  /** The phone's own settings keep the app from showing any. */
  | "refused"
  /** The phone has no Google services, which bring them on Android. */
  | "noGoogle"
  /** Apple or Google gave the app no address just now, as without internet. */
  | "systemAway"
  /** They turn on once the computer is connected. */
  | "computerAway"
  /** The computer has the way, and its last notification did not get through. */
  | "unreached"
  | "updateComputer"
  | Missed
  /** The phone's safe or its system failed. */
  | "failed";

type Link = Pick<
  PhoneLink,
  "view" | "listen" | "isOpen" | "carries" | "ask" | "computer" | "outdated"
>;

interface Parts extends PlaceParts {
  readonly link: Link;
  readonly clock: Clock;
  readonly system: System;
  /** The lock screen's status, on a phone that can show one. */
  readonly lockScreen: Pick<LockScreen, "standing" | "onStanding" | "tookOff"> | undefined;
}

const encodeWay = Schema.encodeSync(NoticesWay);
const readSet = Schema.decodeUnknownOption(NoticesSet);

export class Notices {
  readonly #parts: Parts;
  readonly #place: ServerPlace;
  readonly #listeners = new Set<() => void>();
  #shown: NoticesShown = "starting";
  /** The computer the person wants them from, or null for none, once the app read their choices. */
  #wanted: string | null | undefined;
  #speech: { readonly language: Language; readonly name: string } | undefined;
  /** Whether the person turned them on, or tried again, since the phone was asked last. */
  #turned = false;
  /** Whether the computer was connected when the link said something last, and which it was. */
  #linked: { readonly open: boolean; readonly state: string } = { open: false, state: "" };
  /** Whether something changed that the work under way began without. */
  #due = false;
  #work: Promise<void> | undefined;

  constructor(parts: Parts) {
    this.#parts = parts;
    this.#place = new ServerPlace(parts);
    parts.link.listen(() => this.#heard());
    parts.lockScreen?.onStanding(() => this.#changed());
  }

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  readonly shown = (): NoticesShown => this.#shown;

  /** Ends once there is nothing left to do. */
  readonly settled = (): Promise<void> => this.#work ?? Promise.resolve();

  /** The app speaks `language`, in which the notifications are called `name`. */
  readonly speaks = (language: Language, name: string): void => {
    if (this.#speech?.language === language && this.#speech.name === name) return;
    this.#speech = { language, name };
    this.#changed();
  };

  /** The person wants them from this computer, by its public key, or from none. */
  readonly wanted = (computer: string | null): void => {
    if (this.#wanted === computer) return;
    // The first one is what the person chose before the app started.
    if (this.#wanted !== undefined) {
      this.#shows(computer === null ? "off" : "working");
      this.#turned = computer !== null;
    }
    this.#wanted = computer;
    this.#changed();
  };

  /** The person asks to try again. */
  readonly again = (): void => {
    this.#turned = this.#computer() !== undefined;
    this.#shows(this.#turned ? "working" : "deleting");
    this.#changed();
  };

  /** The app came to the front. The person may come from the phone's settings. */
  readonly front = (): void => this.#changed();

  #heard(): void {
    const { link } = this.#parts;
    const now = { open: link.isOpen(), state: link.view().state };
    const before = this.#linked;
    if (now.open === before.open && now.state === before.state) return;
    this.#linked = now;
    this.#changed();
  }

  /** The phone's computer, where the person wants them from that one. The names of another one's
   * applications need a yes of their own. */
  #computer(): string | undefined {
    const computer = this.#parts.link.computer();
    return computer === this.#wanted ? computer : undefined;
  }

  #shows(shown: NoticesShown): void {
    if (this.#shown === shown) return;
    this.#shown = shown;
    for (const changed of this.#listeners) changed();
  }

  #changed(): void {
    this.#due = true;
    this.#work ??= this.#settles();
  }

  async #settles(): Promise<void> {
    while (this.#due) {
      this.#due = false;
      const shown = await this.#next().catch(() => "failed" as const);
      // What came of it is old where something changed meanwhile.
      if (shown !== undefined && !this.#due) this.#shows(shown);
    }
    this.#work = undefined;
  }

  /** Brings the server and the computer to what holds now, and says how far that got. */
  async #next(): Promise<NoticesShown | undefined> {
    const { link, system } = this.#parts;
    const { state } = link.view();
    const speech = this.#speech;
    if (this.#wanted === undefined || speech === undefined) return undefined;
    if (state === "starting" || state === "unreadable") return undefined;
    await this.#place.read();
    const computer = this.#computer();
    const allowed = computer !== undefined && (await this.#allows(speech.name));
    const over = !allowed || this.#place.computer !== computer;
    if (over) await this.#ends();
    // Also of one that ended before the app did, which then took none away.
    const { ending } = this.#place;
    const left = await this.#place.forgets();
    // Those on show are of the registration that ended, and a tap on one opens nothing any more.
    if (over && ending) await system.clears();
    if (this.#due) return undefined;
    if (computer !== undefined)
      return allowed ? this.#turnsOn(computer, speech.language) : "refused";
    if (left === "updatePhone") return "updateToLeave";
    return left === "forgotten" ? "off" : "leaving";
  }

  #allows(name: string): Promise<boolean> {
    const now = this.#turned;
    this.#turned = false;
    return this.#parts.system.allows({ name, now });
  }

  /** Ends the registration, and tells the computer that there is no way to this phone any more. */
  async #ends(): Promise<void> {
    const { link } = this.#parts;
    await this.#place.leaves();
    const { handed } = this.#place;
    if (handed === undefined) return;
    if (handed === link.computer()) {
      // It hears so on its next connection.
      if (!link.isOpen()) return;
      if ((await link.ask("setNotices", null)).state !== "done") return;
    }
    await this.#place.hands(undefined);
  }

  async #turnsOn(computer: string, language: Language): Promise<NoticesShown | undefined> {
    const { link, system, lockScreen: screen } = this.#parts;
    // They worked before the app started, and most likely go on.
    if (this.#works(computer) && this.#shown === "starting") this.#shows("on");
    if (!link.isOpen()) {
      if (this.#place.computer === undefined) return "computerAway";
    } else {
      // The app itself shows what they are about now.
      await system.clears();
      if (!link.carries("setNotices")) return "updateComputer";
    }
    const address = await this.#address();
    if (typeof address === "string") return address;
    const lockScreen = await screen?.standing();
    const stands = await this.#place.stands(computer, { address: address.at, lockScreen });
    if (typeof stands === "string") return stands;
    if (this.#due) return undefined;
    const way = { phone: stands.id, key: stands.computerKey, language };
    return this.#handsOver(computer, lockScreen ? { ...way, lockScreen: lockScreen.handed } : way);
  }

  /** The app's address, unless the system gives none in time. */
  #address(): Promise<Address> {
    const { clock, system } = this.#parts;
    return new Promise((resolve, reject) => {
      const stops = clock.after(TOKEN_MS, () => resolve("systemAway"));
      void system.address().then(resolve, reject).finally(stops);
    });
  }

  /** Whether `computer` reached the phone the last time. */
  #works(computer: string): boolean {
    return this.#place.handed === computer && this.#place.reached;
  }

  async #handsOver(computer: string, way: NoticesWay): Promise<NoticesShown> {
    const { link } = this.#parts;
    if (!link.isOpen()) return this.#works(computer) ? "on" : "computerAway";
    // Kept first, as the answer can be lost, and the computer has to hear once it is over.
    await this.#place.hands(computer);
    const end = await link.ask("setNotices", encodeWay(way));
    if (end.state === "updateComputer") return "updateComputer";
    if (end.state !== "done") return "unreached";
    const set = readSet(end.value);
    if (Option.isNone(set)) {
      link.outdated();
      return "updatePhone";
    }
    const { reached, outdated, tookOff } = set.value;
    if (tookOff !== undefined) this.#parts.lockScreen?.tookOff(tookOff);
    await this.#place.went(reached);
    if (outdated) return "updateComputer";
    return reached ? "on" : "unreached";
  }
}
