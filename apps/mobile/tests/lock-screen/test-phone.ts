// A stand-in of the phone's own lock screen, for the status the app shows there.
import type { Content } from "@applycalm/core/phone-link/lock-screen";
import type { Phone, Status } from "../../src/lock-screen/lock-screen.ts";

/** It shows one status and says what it was told. */
export class TestPhone implements Phone {
  readonly looks = { space: { s: 8 } };
  readonly told: string[] = [];
  /** What stands there, as one from before the app started does too. */
  shown: string | undefined;
  /** One the system ended itself, which can stay there for hours and takes no more words. */
  left: string | undefined;
  oldAt = 0;
  off = false;
  fails = false;
  /** How many were started, by which each has its name. */
  started = 0;
  /** The address Apple gave the one that stands there. */
  token: string | null = null;
  readonly #hears = new Set<() => void>();

  #status(): Status {
    return {
      id: `status-${this.started}`,
      token: async () => this.token,
      onToken: (heard) => {
        this.#hears.add(heard);
        return () => this.#hears.delete(heard);
      },
      update: async ({ heading }: Content, old: Date) => {
        if (this.fails) throw new Error("It ended meanwhile.");
        this.told.push(`update ${heading}`);
        this.shown = heading;
        this.oldAt = old.getTime();
      },
      end: async () => {
        if (this.fails) throw new Error("The phone is busy.");
        if (this.shown === undefined && this.left === undefined) return;
        this.told.push("end");
        this.shown = undefined;
        this.left = undefined;
      },
    };
  }

  /** Apple gives the status an address. */
  readonly gets = (token: string) => {
    this.token = token;
    for (const heard of this.#hears) heard();
  };

  /** The system ends one after eight hours. */
  readonly expires = () => {
    this.left = this.shown;
    this.shown = undefined;
  };

  readonly start = async ({ heading }: Content, old: Date) => {
    if (this.off) return undefined;
    this.told.push(`start ${heading}`);
    this.started += 1;
    this.token = null;
    this.shown = heading;
    this.oldAt = old.getTime();
    return this.#status();
  };
  readonly running = async () => (this.shown === undefined ? [] : [this.#status()]);
}
