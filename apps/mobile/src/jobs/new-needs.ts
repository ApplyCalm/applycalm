// What began to wait for the person while they are on a screen of the app that does not say so.
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Clock } from "@applycalm/core/phone-side/clock";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { LANDED_MS } from "../parts/landing.ts";

type Need = NeedsYou["waiting"][number];

/** Long enough to read three short lines and to press them. */
export const SHOWN_MS = 8000;

/** The screen the person is at, as the navigator names it. */
interface Place {
  readonly name: string;
  readonly params?: object | undefined;
}

/** The first page of the first tab. The navigator names what is around it until its pages are drawn. */
const LIST: readonly string[] = ["tabs", "needsYouTab", "needsYou"];

/** The application a card offers of what waits, so that it is known before the card is drawn. */
type Offer = (waiting: readonly Need[]) => string | undefined;

const idOf = ({ application, key }: Need): string => `${application} ${key}`;

/** Whether the person has it before them at `place`. */
function saidAt(place: Place | undefined, { application }: Need): boolean {
  if (place === undefined) return false;
  const { name, params = {} } = place;
  return LIST.includes(name) || ("application" in params && params.application === application);
}

export class NewNeeds {
  readonly #link: Pick<PhoneLink, "view" | "listen">;
  readonly #clock: Clock;
  readonly #listeners = new Set<() => void>();
  /** What waited since its application began to wait. Undefined until the computer said it. One can
   * go behind another of its application for a while, and is no news when it is back. */
  #known: Set<string> | undefined;
  #shown: readonly Need[] = [];
  #place: Place | undefined;
  /** What each card on the screen offers already, of what waits. */
  #offered: readonly Offer[] = [];
  #holds = 0;
  #stop: () => void = () => undefined;
  #left: (() => void) | undefined;

  constructor(link: Pick<PhoneLink, "view" | "listen">, clock: Clock) {
    this.#link = link;
    this.#clock = clock;
    link.listen(() => this.#read());
  }

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** What to tell the person of, the one that came first at the start. */
  readonly shown = (): readonly Need[] => this.#shown;

  /** Whether it went a moment ago, and its place still takes the press that was meant for it. */
  readonly left = (): boolean => this.#left !== undefined;

  /** The person is at `place` now. */
  readonly at = (place: Place | undefined): void => {
    this.#place = place;
    this.#show(this.#shown.filter((need) => !this.#said(need)));
  };

  /** A card on the screen offers the application `offer` gives, until what this gives is called. */
  readonly offers = (offer: Offer): (() => void) => {
    this.#offered = [...this.#offered, offer];
    this.#show(this.#shown.filter((need) => !this.#said(need)));
    return () => {
      this.#offered = this.#offered.toSpliced(this.#offered.indexOf(offer), 1);
    };
  };

  readonly close = (): void => this.#show([]);

  /** Its time stands still until what this gives is called: a sheet lies over it, the app is away, or
   * a screen reader needs longer to come to it. */
  readonly hold = (): (() => void) => {
    this.#holds += 1;
    this.#counts();
    return () => {
      this.#holds -= 1;
      this.#counts();
    };
  };

  #said(need: Need): boolean {
    const view = this.#link.view();
    const waiting = view.state === "paired" ? (view.waiting ?? []) : [];
    return (
      saidAt(this.#place, need) ||
      this.#offered.some((offer) => offer(waiting) === need.application)
    );
  }

  #read(): void {
    const view = this.#link.view();
    if (view.state !== "paired") {
      this.#known = undefined;
      this.#show([]);
      return;
    }
    const { waiting, old } = view;
    if (waiting === undefined || old) return;
    const known = this.#known;
    const wait = (id: string) => waiting.some((need) => id.startsWith(`${need.application} `));
    this.#known = new Set([...[...(known ?? [])].filter(wait), ...waiting.map(idOf)]);
    const standing = this.#shown.flatMap(
      (before) => waiting.find((need) => idOf(need) === idOf(before)) ?? [],
    );
    const fresh = waiting.filter((need) => known?.has(idOf(need)) === false && !this.#said(need));
    this.#show([...standing, ...fresh]);
  }

  #counts(): void {
    this.#stop();
    if (this.#holds === 0 && this.#shown.length > 0)
      this.#stop = this.#clock.after(SHOWN_MS, this.close);
  }

  #show(needs: readonly Need[]): void {
    const before = this.#shown;
    if (needs.length === 0 && before.length === 0) return;
    this.#shown = needs;
    // Each has the whole time from when it comes up, also the one that was behind another.
    const [first, last] = [needs[0], before[0]].map((need) => need && idOf(need));
    if (needs.length > before.length || first !== last) this.#counts();
    this.#left?.();
    this.#left = undefined;
    if (needs.length === 0)
      this.#left = this.#clock.after(LANDED_MS, () => {
        this.#left = undefined;
        this.#tells();
      });
    this.#tells();
  }

  #tells(): void {
    for (const changed of this.#listeners) changed();
  }
}
