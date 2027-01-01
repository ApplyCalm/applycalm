// The person's profile on the computer, by its names and years. The phone holds it in memory alone, and
// asks for it each time the person comes to it, as the computer tells of no change of it.
import { PhoneProfile } from "@applycalm/core/phone-link/profile";
import { Option, Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import type { FormDone } from "./open-form.ts";

export interface ProfileShown {
  /** Undefined until the computer gave it once. */
  readonly profile: PhoneProfile | undefined;
  /** The phone asks for it now. */
  readonly looking: boolean;
  /** Why the last look brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
  /** What the form the person comes back from did. */
  readonly told: FormDone | undefined;
}

const NONE: ProfileShown = {
  profile: undefined,
  looking: false,
  trouble: undefined,
  told: undefined,
};
const decode = Schema.decodeUnknownOption(PhoneProfile);

export class MyProfile {
  readonly #link: PhoneLink;
  readonly #listeners = new Set<() => void>();
  #shown = NONE;
  /** Whether the person has it before them. */
  #watched = false;
  #stale = true;
  #reading = false;
  #open: boolean;

  constructor(link: PhoneLink) {
    this.#link = link;
    this.#open = link.isOpen();
    link.listen(() => this.#follow());
  }

  readonly shown = (): ProfileShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person sees it, or a form or another app over it. */
  readonly watched = (now: boolean): void => {
    if (now === this.#watched) return;
    this.#watched = now;
    if (now) this.#changed();
    // What was said about a form is read by now, unless it leads to CVs one after another.
    else if ((this.#shown.told?.stopped ?? []).length === 0) this.heard();
  };

  /** The person asks for it again. */
  readonly again = (): void => {
    this.#show({ trouble: undefined });
    this.#changed();
  };

  /** A form did what the person asked. */
  readonly tells = (done: FormDone): void => {
    this.#show({ told: done });
    this.#changed();
  };

  readonly heard = (): void => {
    if (this.#shown.told !== undefined) this.#show({ told: undefined });
  };

  #changed(): void {
    this.#stale = true;
    if (!this.#reading) void this.#read();
  }

  #follow(): void {
    const before = this.#open;
    this.#open = this.#link.isOpen();
    if (this.#link.view().state !== "paired" && this.#shown !== NONE) {
      this.#shown = NONE;
      this.#show({});
    }
    if (before !== this.#open) this.#changed();
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#stale && this.#watched && this.#open) {
      this.#stale = false;
      this.#show({ looking: true });
      const end = await this.#link.ask("getProfile");
      // The connection ended, and the next one reads it anew.
      if (!this.#open) {
        this.#stale = true;
        break;
      }
      const came = end.state === "done" ? Option.getOrUndefined(decode(end.value)) : undefined;
      if (end.state === "done" && came === undefined) {
        this.#link.outdated();
        break;
      }
      if (came !== undefined) this.#show({ profile: came, trouble: undefined });
      else this.#show({ trouble: end.state === "updateComputer" ? "updateComputer" : "failed" });
    }
    this.#reading = false;
    if (this.#shown.looking) this.#show({ looking: false });
  }

  #show(change: Partial<ProfileShown>): void {
    if (Object.keys(change).length > 0) this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
