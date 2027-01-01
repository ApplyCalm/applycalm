// Every application on the computer, as rows. The phone holds them in memory alone, and asks for
// them while the person looks at the list and something of it is new.
import { type ListAsked, PhoneApplications } from "../phone-link/applications.ts";
import { Option, Schema } from "effect";
import type { Clock } from "./clock.ts";
import type { ComputerLink } from "./computer-link.ts";

export type Listed = PhoneApplications["applications"][number];

export interface ListShown {
  /** The one changed last first. Undefined until the computer gave all of them once. */
  readonly rows: readonly Listed[] | undefined;
  /** Why the last look brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
}

/** Between two looks. An agent at work changes its application every few seconds. */
export const REST_MS = 10_000;

const NONE: ListShown = { rows: undefined, trouble: undefined };
const decode = Schema.decodeUnknownOption(PhoneApplications);

export class ApplicationList {
  readonly #link: ComputerLink;
  readonly #clock: Clock;
  readonly #listeners = new Set<() => void>();
  #shown = NONE;
  /** Whether the person has the list before them. */
  #watched = false;
  /** Whether the computer may have other rows than these. */
  #stale = true;
  #reading = false;
  #stopResting: (() => void) | undefined;
  #open: boolean;
  /** What the computer said last of what waits, which it repeats every few seconds. */
  #said = "";

  constructor(link: ComputerLink, clock: Clock) {
    this.#link = link;
    this.#clock = clock;
    this.#open = link.isOpen();
    link.listen(() => this.#follow());
    link.onMessage((message) => {
      if (message.type === "jobChanged") this.#changed();
      if (message.type !== "needsYou") return;
      const said = JSON.stringify(message);
      if (said !== this.#said) this.#changed();
      this.#said = said;
    });
  }

  readonly shown = (): ListShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person sees the list, or another screen or another app over it. */
  readonly watched = (now: boolean): void => {
    this.#watched = now;
    this.#look();
  };

  /** The person asks for the list that did not come. */
  readonly again = (): void => {
    this.#rested();
    // An empty list from before says nothing of the one that is read now.
    const { rows } = this.#shown;
    this.#show({ trouble: undefined, rows: rows?.length === 0 ? undefined : rows });
    this.#changed();
  };

  #changed(): void {
    this.#stale = true;
    this.#look();
  }

  #follow(): void {
    const before = this.#open;
    this.#open = this.#link.isOpen();
    if (this.#link.view().state !== "paired" && this.#shown !== NONE) this.#show(NONE);
    if (before === this.#open) return;
    // What changed meanwhile was said to nobody.
    this.#rested();
    this.#changed();
  }

  #rested(): void {
    this.#stopResting?.();
    this.#stopResting = undefined;
  }

  #look(): void {
    if (!this.#watched || !this.#open || !this.#stale) return;
    if (!this.#reading && this.#stopResting === undefined) void this.#read();
  }

  async #read(): Promise<void> {
    this.#reading = true;
    this.#stale = false;
    const came = await this.#parts();
    this.#reading = false;
    // The connection ended, and the next one reads the list anew.
    if (came === "lost") {
      this.#changed();
      return;
    }
    if (came === "failed") this.#stale = true;
    this.#show(typeof came === "string" ? { trouble: came } : { rows: came, trouble: undefined });
    this.#stopResting = this.#clock.after(REST_MS, () => {
      this.#stopResting = undefined;
      this.#look();
    });
  }

  /** Every part, one after another. A row that changes meanwhile moves to a part already read, so
   * the list is read again when fewer came than there are. */
  async #parts(): Promise<readonly Listed[] | "lost" | NonNullable<ListShown["trouble"]>> {
    const rows = new Map<string, Listed>();
    let after: ListAsked["after"] = null;
    for (;;) {
      const end = await this.#link.ask("listApplications", { after });
      if (!this.#open) return "lost";
      if (end.state === "updateComputer") return "updateComputer";
      if (end.state !== "done") return "failed";
      const part = Option.getOrUndefined(decode(end.value));
      if (part === undefined) {
        this.#link.outdated();
        return "lost";
      }
      for (const row of part.applications) rows.set(row.application, row);
      const last = part.applications.at(-1);
      if (!part.more || last === undefined) {
        if (rows.size !== part.total) this.#stale = true;
        return [...rows.values()];
      }
      after = { application: last.application, changedAt: last.changedAt };
    }
  }

  #show(change: Partial<ListShown>): void {
    this.#shown = change === NONE ? NONE : { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
