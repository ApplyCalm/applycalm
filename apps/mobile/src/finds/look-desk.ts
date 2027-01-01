// The searches for jobs the person opened on the phone since the app started, each kept in step with
// the connection. They are gone with the app, and once the phone has no computer.
import type { Clock } from "@applycalm/core/phone-side/clock";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { onSearchesChanged } from "./look-list.ts";
import { OpenLook } from "./open-look.ts";

/** Between two reads for a change of an application. An agent at work makes one every few seconds. */
export const REST_MS = 10_000;

export class LookDesk {
  readonly #link: PhoneLink;
  readonly #looks = new Map<string, OpenLook>();
  /** The applications that changed since the last read for one. */
  readonly #changed = new Set<string>();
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
      if (message.type !== "jobChanged") return;
      this.#changed.add(message.application);
      if (this.#resting) return;
      this.#resting = true;
      clock.after(REST_MS, () => {
        this.#resting = false;
        for (const look of this.#about()) look.look();
        this.#changed.clear();
      });
    });
  }

  /** The searches with a job whose application changed. */
  #about(): readonly OpenLook[] {
    return [...this.#looks.values()].filter((one) =>
      one
        .shown()
        .look?.jobs.some(
          ({ application }) => application !== null && this.#changed.has(application),
        ),
    );
  }

  look(search: string): OpenLook {
    const known = this.#looks.get(search);
    if (known !== undefined) return known;
    const look = new OpenLook(search, this.#link);
    this.#looks.set(search, look);
    return look;
  }
}
