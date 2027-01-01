// The person's CVs on the computer, as rows. The phone holds them in memory alone, and asks for them
// each time the person comes to the list, as the computer tells of no change of a CV.
import { PhoneCvs } from "@applycalm/core/phone-link/cvs";
import { Option, Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

export type ListedCv = PhoneCvs["cvs"][number];

export interface CvsShown {
  /** The one used last first. Undefined until the computer gave them once. */
  readonly rows: readonly ListedCv[] | undefined;
  /** Why the last look brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
}

const NONE: CvsShown = { rows: undefined, trouble: undefined };
const decode = Schema.decodeUnknownOption(PhoneCvs);

export class CvList {
  readonly #link: PhoneLink;
  readonly #listeners = new Set<() => void>();
  #shown = NONE;
  /** Whether the person has the list before them. */
  #watched = false;
  #stale = true;
  #reading = false;
  #open: boolean;

  constructor(link: PhoneLink) {
    this.#link = link;
    this.#open = link.isOpen();
    link.listen(() => this.#follow());
    link.onMessage(({ type }) => {
      // The computer says what waits every ten seconds. The person may be adding their first CV.
      if (type === "needsYou" && this.#shown.rows?.length === 0) this.#changed();
    });
  }

  readonly shown = (): CvsShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person sees the list, or another screen or another app over it. */
  readonly watched = (now: boolean): void => {
    const comes = now && !this.#watched;
    this.#watched = now;
    if (comes) this.#changed();
  };

  /** The person asks for the list again. */
  readonly again = (): void => {
    this.#show({ trouble: undefined });
    this.#changed();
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
      const end = await this.#link.ask("listCvs");
      // The connection ended, and the next one reads the list anew.
      if (!this.#open) {
        this.#stale = true;
        break;
      }
      const came = end.state === "done" ? Option.getOrUndefined(decode(end.value)) : undefined;
      if (end.state === "done" && came === undefined) {
        this.#link.outdated();
        break;
      }
      if (came !== undefined) this.#show({ rows: came.cvs, trouble: undefined });
      else this.#show({ trouble: end.state === "updateComputer" ? "updateComputer" : "failed" });
    }
    this.#reading = false;
  }

  #show(change: Partial<CvsShown>): void {
    if (Object.keys(change).length > 0) this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
