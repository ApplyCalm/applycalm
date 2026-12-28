// The searches for jobs the person opened on the phone since the app started, each kept in step with
// the connection. They are gone with the app, and once the phone has no computer.
import type { Clock } from "../link/clock.ts";
import type { PhoneLink } from "../link/phone-link.ts";
import { onSearchesChanged } from "./look-list.ts";
import { OpenLook } from "./open-look.ts";

/** Between two reads for a change of an application. An agent at work makes one every few seconds. */
export const REST_MS = 10_000;

export class LookDesk {
  readonly #link: PhoneLink;
  readonly #looks = new Map<string, OpenLook>();
  #resting = false;

  constructor(link: PhoneLink, clock: Clock) {
    this.#link = link;
    link.listen(() => {
      for (const look of this.#looks.values()) look.follow();
      if (link.view().state !== "paired") this.#looks.clear();
    });
    onSearchesChanged(link, () => {
      for (const look of this.#looks.values()) look.look();
    });
    link.onMessage((message) => {
      // The row of a started job says how far its application is.
      if (message.type !== "jobChanged" || this.#resting) return;
      const { application } = message;
      const about = [...this.#looks.values()].filter((one) =>
        one.shown().look?.jobs.some((job) => job.application === application),
      );
      if (about.length === 0) return;
      this.#resting = true;
      clock.after(REST_MS, () => {
        this.#resting = false;
        for (const look of about) look.look();
      });
    });
  }

  look(search: string): OpenLook {
    const known = this.#looks.get(search);
    if (known !== undefined) return known;
    const look = new OpenLook(search, this.#link);
    this.#looks.set(search, look);
    return look;
  }
}
