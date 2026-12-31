// Notifications while the app is closed (docs/ARCHITECTURE.md §8). Once the person turns them on,
// the phone registers at ApplyCalm's own server and hands its computer a way to itself there.
import { NoticesSet, NoticesWay } from "@applycalm/core/phone-link/notices";
import { Option, Schema } from "effect";
import type { Language } from "../languages.ts";
import type { Clock } from "../link/clock.ts";
import type { PhoneLink } from "../link/phone-link.ts";
import { type PlaceParts, type Registration, ServerPlace } from "./server-place.ts";
import type { Missed } from "./server.ts";

/** How long the system has to give the app's address. Without internet it gives no answer. */
export const TOKEN_MS = 15_000;

/** What the phone's system does with notifications. */
export interface System {
  /** Whether it shows them. It asks the person the first time. */
  readonly allows: () => Promise<boolean>;
  /** The address Apple gave this app on this phone. */
  readonly address: () => Promise<string>;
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
  | "working"
  | "on"
  /** The phone's own settings keep the app from showing any. */
  | "refused"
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
  /** Keeps in the settings that the person wants none any more. */
  readonly takesBack: () => Promise<void>;
}

const encodeWay = Schema.encodeSync(NoticesWay);
const readSet = Schema.decodeUnknownOption(NoticesSet);

export class Notices {
  readonly #parts: Parts;
  readonly #place: ServerPlace;
  readonly #listeners = new Set<() => void>();
  #shown: NoticesShown = "starting";
  /** Whether the person wants them, once the app read their choices. */
  #wanted: boolean | undefined;
  /** Whether the settings still say yes, though the computer that yes was for is forgotten. */
  #oldYes = false;
  #language: Language | undefined;
  /** Whether the computer was connected when the link said something last, and which it was. */
  #linked: { readonly open: boolean; readonly state: string } = { open: false, state: "" };
  /** Whether something changed that the work under way began without. */
  #due = false;
  #work: Promise<void> | undefined;

  constructor(parts: Parts) {
    this.#parts = parts;
    this.#place = new ServerPlace(parts);
    parts.link.listen(() => this.#heard());
  }

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  readonly shown = (): NoticesShown => this.#shown;

  /** Ends once there is nothing left to do. */
  readonly settled = (): Promise<void> => this.#work ?? Promise.resolve();

  readonly speaks = (language: Language): void => {
    if (this.#language === language) return;
    this.#language = language;
    this.#changed();
  };

  readonly wanted = (wanted: boolean): void => {
    if (this.#wanted === wanted) return;
    // The first one is what the person chose before the app started.
    if (this.#wanted !== undefined) this.#shows(wanted ? "working" : "off");
    this.#wanted = wanted;
    this.#endsYes();
    this.#changed();
  };

  /** The person asks to try again. */
  readonly again = (): void => {
    this.#shows(this.#wanted === true ? "working" : "deleting");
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
    this.#endsYes();
    this.#changed();
  }

  /** The names of another computer's applications need a yes of their own. */
  #endsYes(): void {
    if (this.#wanted !== true || this.#linked.state !== "alone") return;
    this.#wanted = false;
    this.#oldYes = true;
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
    const { link, system, takesBack } = this.#parts;
    const { state } = link.view();
    if (this.#wanted === undefined || state === "starting" || state === "unreadable")
      return undefined;
    if (this.#oldYes) {
      await takesBack();
      this.#oldYes = false;
    }
    await this.#place.read();
    const computer = link.computer();
    const on = this.#wanted && computer !== undefined;
    const allowed = on && (await system.allows());
    if (!allowed || this.#place.computer !== computer) await this.#ends(computer);
    const forgotten = await this.#place.forgets();
    if (this.#due) return undefined;
    if (!on) return forgotten ? "off" : "leaving";
    return allowed ? this.#turnsOn(computer) : "refused";
  }

  /** Ends the registration, and tells the computer that there is no way to this phone any more. */
  async #ends(computer: string | undefined): Promise<void> {
    const { link } = this.#parts;
    await this.#place.leaves();
    const { handed } = this.#place;
    if (handed === undefined) return;
    if (handed === computer) {
      // It hears so on its next connection.
      if (!link.isOpen()) return;
      if ((await link.ask("setNotices", null)).state !== "done") return;
    }
    await this.#place.hands(undefined);
  }

  async #turnsOn(computer: string): Promise<NoticesShown | undefined> {
    const { link, system } = this.#parts;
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
    if (address === undefined) return "serverAway";
    const stands = await this.#place.stands(computer, address);
    if (typeof stands === "string") return stands;
    return this.#due ? undefined : this.#handsOver(stands);
  }

  /** The app's address, or undefined where the system gives none in time. */
  #address(): Promise<string | undefined> {
    const { clock, system } = this.#parts;
    return new Promise((resolve, reject) => {
      const stops = clock.after(TOKEN_MS, () => resolve(undefined));
      void system.address().then(resolve, reject).finally(stops);
    });
  }

  /** Whether `computer` reached the phone the last time. */
  #works(computer: string): boolean {
    return this.#place.handed === computer && this.#place.reached;
  }

  async #handsOver({ id, computer, computerKey }: Registration): Promise<NoticesShown> {
    const { link } = this.#parts;
    if (!link.isOpen()) return this.#works(computer) ? "on" : "computerAway";
    // Kept first, as the answer can be lost, and the computer has to hear once it is over.
    await this.#place.hands(computer);
    const language = this.#language ?? "en";
    const end = await link.ask("setNotices", encodeWay({ phone: id, key: computerKey, language }));
    if (end.state === "updateComputer") return "updateComputer";
    if (end.state !== "done") return "unreached";
    const set = readSet(end.value);
    if (Option.isNone(set)) {
      link.outdated();
      return "updatePhone";
    }
    const { reached, outdated } = set.value;
    await this.#place.went(reached);
    if (outdated) return "updateComputer";
    return reached ? "on" : "unreached";
  }
}
