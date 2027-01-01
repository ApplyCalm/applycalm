// The person's searches for jobs on the computer, as rows. The phone holds them in memory alone, and
// asks for them while the person looks at them and something of a search is new.
import { PhoneLooks } from "@applycalm/core/phone-link/find-jobs";
import { Option, Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

export type ListedLook = PhoneLooks["looks"][number];

export interface LooksShown {
  /** The one that looked last first. Undefined until the computer gave them once. */
  readonly rows: readonly ListedLook[] | undefined;
  /** Why the last look brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
}

const NONE: LooksShown = { rows: undefined, trouble: undefined };
const decode = Schema.decodeUnknownOption(PhoneLooks);

/** Calls `changed` each time the computer says another thing of the searches than before. */
export function onSearchesChanged(link: PhoneLink, changed: () => void): () => void {
  let said = "";
  return link.onMessage((message) => {
    if (message.type !== "needsYou") return;
    const now = JSON.stringify(message.newJobs ?? null);
    if (now !== said) changed();
    said = now;
  });
}

export class LookList {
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
    onSearchesChanged(link, () => this.#changed());
  }

  readonly shown = (): LooksShown => this.#shown;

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
    if (this.#link.view().state !== "paired" && this.#shown !== NONE) this.#show(NONE);
    if (before !== this.#open) this.#changed();
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#stale && this.#watched && this.#open) {
      this.#stale = false;
      const end = await this.#link.ask("listLooks");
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
      if (came !== undefined) this.#show({ rows: came.looks, trouble: undefined });
      else this.#show({ trouble: end.state === "updateComputer" ? "updateComputer" : "failed" });
    }
    this.#reading = false;
  }

  #show(change: Partial<LooksShown>): void {
    this.#shown = change === NONE ? NONE : { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
