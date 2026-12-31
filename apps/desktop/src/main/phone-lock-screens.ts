// The status on a phone's lock screen while its app is closed (docs/ARCHITECTURE.md §8). The phone
// starts it and changes it while its app is open. From then on this computer changes it through
// ApplyCalm's own server, in the words the phone handed over, and takes it off at the end.
import { aboutOf, contentOf, OLD_MS, RENEW_MS } from "@applycalm/core/phone-link/lock-screen";
import { wordsFrom } from "@applycalm/core/phone-link/lock-screen-texts";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { DateTime } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";
import { sameStatus, type WithLockScreen } from "./phone-notice-file.ts";
import type { PhoneNotices } from "./phone-notices.ts";
import type { Passed, PassToLockScreen } from "./server-notices.ts";

/** How soon it is tried again after it did not get through, or a look at the applications failed. */
const AGAIN_MS = 60_000;
/** How long nothing has to wait or work before the status goes. The agent goes on a few seconds
 * after an answer, and only the phone's open app can start another status. */
const SETTLES_MS = 10_000;

export interface PhoneLockScreensOptions {
  /** What keeps the way to each phone, with the status that stands there. */
  readonly notices: Pick<
    PhoneNotices,
    "lockScreens" | "stillStands" | "allows" | "statusOver" | "listen"
  >;
  readonly server: PassToLockScreen;
  /** What the phones are told, once Phone access is served. */
  readonly phones: () => PhonesTold | undefined;
  /** Runs `then` in `ms`, unless the app closed by then. */
  readonly after: (then: () => void, ms: number) => void;
  readonly failed: (error: unknown) => void;
}

export interface PhonesTold {
  /** What waits on the person and what works, as a connected phone hears it. */
  readonly needs: () => Promise<NeedsYou>;
  /** Whether the app of this phone is open, so it shows the status itself. */
  readonly isHere: (phone: number) => boolean;
  /** Whether the person turned Phone access off, which is not so while the app starts or quits. */
  readonly turnedOff: () => boolean;
}

/** What this computer told a phone's status last. */
interface Told {
  readonly to: WithLockScreen;
  /** What got through to it, or nothing yet. */
  readonly shows: string | undefined;
  /** Whether the phone's open app shows it, it stands for now, it has to be told again, or it takes
   * nothing until a wait is over. */
  now: "here" | "stands" | "again" | "waits";
}

export class PhoneLockScreens {
  readonly #options: PhoneLockScreensOptions;
  readonly #looks = oneAtATime();
  /** The look that has not begun yet, which sees every change so far. */
  #next: Promise<void> | undefined;
  /** By the phone's public key. */
  readonly #told = new Map<string, Told>();
  /** Since when nothing waits and nothing works, while a phone's app is closed. */
  #quiet: { long: boolean } | undefined;
  /** The server takes nothing any more from this version of the app. */
  #outdated = false;

  constructor(options: PhoneLockScreensOptions) {
    this.#options = options;
    options.notices.listen(() => this.changed());
  }

  /** Looks at the applications and the phones again, as something of them changed. */
  changed(): void {
    this.#next ??= this.#looks
      .inTurn(() => {
        this.#next = undefined;
        return this.#look();
      })
      .catch((error: unknown) => {
        this.#options.failed(error);
        this.#options.after(() => this.changed(), AGAIN_MS);
      });
  }

  /** Ends once every look so far has ended. */
  async idle(): Promise<void> {
    await this.#next;
    await this.#looks.idle();
  }

  async #look(): Promise<void> {
    const { notices, phones } = this.#options;
    const told = phones();
    if (told === undefined || this.#outdated) return;
    const standing = await notices.lockScreens();
    const away = standing.filter(({ id }) => !told.isHere(id));
    for (const to of standing) this.#finds(to, away.includes(to));
    await Promise.all([this.#left(standing), this.#tells(away, told)]);
  }

  /** Keeps what is known of the status of `to`, which its open app changes by itself. */
  #finds(to: WithLockScreen, away: boolean): void {
    const last = this.#last(to);
    if (away && last !== undefined && last.now !== "here") return;
    this.#told.set(to.publicKey, { to, shows: undefined, now: away ? "again" : "here" });
  }

  /**
   * Takes it off the phones the person removed, and tries until that got through or the app closes.
   * A phone that wants no more of this, or shows none any more, sees to its own.
   */
  async #left(standing: readonly WithLockScreen[]): Promise<void> {
    const still = new Set(standing.map(({ publicKey }) => publicKey));
    const left = [...this.#told.values()].filter(({ to }) => !still.has(to.publicKey));
    await Promise.all(
      left.map(async ({ to }) => {
        if (await this.#options.notices.allows(to.publicKey)) this.#told.delete(to.publicKey);
        else await this.#ends(to);
      }),
    );
  }

  async #tells(away: readonly WithLockScreen[], told: PhonesTold): Promise<void> {
    if (away.length === 0) {
      this.#quiet = undefined;
      return;
    }
    const needs = told.turnedOff() ? undefined : await told.needs();
    const over = needs === undefined || aboutOf(needs).length === 0;
    if (!over) this.#quiet = undefined;
    // Nobody sees a list once Phone access is off, so nothing has to settle first.
    else if (needs !== undefined && !this.#settled()) return;
    await Promise.all(away.map((to) => (over ? this.#ends(to) : this.#shows(to, needs))));
  }

  /** Whether nothing waited and nothing worked for long enough. */
  #settled(): boolean {
    if (this.#quiet === undefined) {
      const quiet = { long: false };
      this.#quiet = quiet;
      this.#options.after(() => {
        quiet.long = true;
        this.changed();
      }, SETTLES_MS);
    }
    return this.#quiet.long;
  }

  /** What the status of `to` was told, unless the phone handed over another one or another way. */
  #last(to: WithLockScreen): Told | undefined {
    const last = this.#told.get(to.publicKey);
    return last !== undefined && sameStatus(last.to, to) ? last : undefined;
  }

  async #ends(to: WithLockScreen): Promise<void> {
    const last = this.#last(to);
    if (last?.now === "waits") return;
    const { server, notices } = this.#options;
    const ended = await server.end(to.way, to.lockScreen.status);
    if (ended !== "passed") return this.#went(to, ended, last?.shows);
    this.#told.delete(to.publicKey);
    await notices.statusOver(to, "tookOff");
  }

  async #shows(to: WithLockScreen, needs: NeedsYou): Promise<void> {
    const { way, lockScreen } = to;
    const last = this.#last(to);
    if (last?.now === "waits") return;
    const content = contentOf(needs, wordsFrom(way.language, lockScreen.texts));
    const shows = JSON.stringify({ ...content, ...lockScreen.looks });
    if (last?.now === "stands" && last.shows === shows) return;
    if (!(await this.#stillAway(to))) return;
    const oldAt = DateTime.makeUnsafe(Date.now() + OLD_MS);
    const now = { shows, oldAt, news: last?.shows !== shows };
    const passed = await this.#options.server.show(way, lockScreen.status, now);
    return this.#went(to, passed, passed === "passed" ? shows : last?.shows);
  }

  /** Whether `to` may still be told, as the person can have removed it or opened its app since the
   * look began. */
  async #stillAway(to: WithLockScreen): Promise<boolean> {
    const stands = await this.#options.notices.stillStands(to);
    const told = this.#options.phones();
    return stands && told?.turnedOff() === false && !told.isHere(to.id);
  }

  /** Keeps how a word to `to` went, after which `shows` stands there as far as this computer knows. */
  async #went(to: WithLockScreen, passed: Passed, shows: string | undefined): Promise<void> {
    const { publicKey } = to;
    if (passed === "outdated") {
      this.#outdated = true;
      return;
    }
    if (passed === "gone") {
      this.#told.delete(publicKey);
      return this.#options.notices.statusOver(to, "gone");
    }
    const told: Told = { to, shows, now: passed === "passed" ? "stands" : "waits" };
    this.#told.set(publicKey, told);
    this.#options.after(
      () => {
        if (this.#told.get(publicKey) !== told) return;
        told.now = "again";
        this.changed();
      },
      passed === "passed" ? RENEW_MS : Math.max(AGAIN_MS, passed.wait),
    );
  }
}
