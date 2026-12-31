// The status on a phone's lock screen while its app is closed (docs/ARCHITECTURE.md §8). The phone
// starts it and changes it while its app is open. From then on this computer changes it through
// ApplyCalm's own server, in the words the phone handed over, and takes it off at the end.
import { contentOf, OLD_MS, RENEW_MS } from "@applycalm/core/phone-link/lock-screen";
import { wordsFrom } from "@applycalm/core/phone-link/lock-screen-texts";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { DateTime } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";
import type { PhoneNotices, WithLockScreen } from "./phone-notices.ts";
import type { Passed, PassToLockScreen } from "./server-notices.ts";

/** How soon it is tried again after it did not get through, or a look at the applications failed. */
const AGAIN_MS = 60_000;

export interface PhoneLockScreensOptions {
  /** What keeps the way to each phone, with the status that stands there. */
  readonly notices: Pick<PhoneNotices, "lockScreens" | "statusOver">;
  readonly server: PassToLockScreen;
  /** What the phones are told, once Phone access is served. */
  readonly phones: () => PhonesTold | undefined;
  /** Whether the person has Phone access on. */
  readonly phonesOn: () => boolean;
  /** Runs `then` in `ms`, unless the app closed by then. */
  readonly after: (then: () => void, ms: number) => void;
  readonly failed: (error: unknown) => void;
}

export interface PhonesTold {
  /** What waits on the person and what works, as a connected phone hears it. */
  readonly needs: () => Promise<NeedsYou>;
  /** Whether the app of this phone is open, so it shows the status itself. */
  readonly isHere: (phone: number) => boolean;
}

/** What this computer told a phone's status last. */
interface Told {
  readonly to: WithLockScreen;
  /** What got through to it, or nothing yet. */
  readonly shows: string | undefined;
  /** Whether it stands for now, has to be told again, or takes nothing until a wait is over. */
  now: "stands" | "again" | "waits";
}

export class PhoneLockScreens {
  readonly #options: PhoneLockScreensOptions;
  readonly #looks = oneAtATime();
  /** The look that has not begun yet, which sees every change so far. */
  #next: Promise<void> | undefined;
  /** By the phone's public key, for the phones whose app is closed. */
  readonly #told = new Map<string, Told>();
  /** The server takes nothing any more from this version of the app. */
  #outdated = false;

  constructor(options: PhoneLockScreensOptions) {
    this.#options = options;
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
    const { notices, phones, phonesOn } = this.#options;
    const told = phones();
    if (told === undefined || this.#outdated) return;
    const standing = await notices.lockScreens();
    const away = standing.filter(({ id }) => !told.isHere(id));
    for (const { id, publicKey } of standing) if (told.isHere(id)) this.#told.delete(publicKey);
    await this.#removed(new Set(standing.map(({ publicKey }) => publicKey)));
    if (away.length === 0) return;
    const needs = phonesOn() ? await told.needs() : undefined;
    await Promise.all(away.map((to) => this.#tells(to, needs)));
  }

  /** Takes it off the phones the person removed, once, as nobody would be told that it stayed. */
  async #removed(standing: ReadonlySet<string>): Promise<void> {
    const removed = [...this.#told].filter(([publicKey]) => !standing.has(publicKey));
    for (const [publicKey] of removed) this.#told.delete(publicKey);
    const { server } = this.#options;
    await Promise.all(removed.map(([, { to }]) => server.end(to.way, to.lockScreen.status)));
  }

  /** Tells the phone `to` what `needs` says, or takes the status off where that is nothing. */
  async #tells(to: WithLockScreen, needs: NeedsYou | undefined): Promise<void> {
    const { publicKey, way, lockScreen } = to;
    const { status, texts, looks } = lockScreen;
    const before = this.#told.get(publicKey);
    const last = before?.to.lockScreen.status === status ? before : undefined;
    if (last?.now === "waits") return;
    const content = needs && contentOf(needs, wordsFrom(way.language, texts));
    const { server, notices } = this.#options;
    if (content === undefined) {
      const ended = await server.end(way, status);
      if (ended !== "passed") return this.#went(to, ended, last?.shows);
      this.#told.delete(publicKey);
      return notices.statusOver(publicKey, status);
    }
    const shows = JSON.stringify({ ...content, ...looks });
    if (last?.shows === shows && last.now === "stands") return;
    // The first word after the phone's own says what stands there already.
    const news = last?.shows !== undefined && last.shows !== shows;
    const oldAt = DateTime.makeUnsafe(Date.now() + OLD_MS);
    const passed = await server.show(way, status, { shows, oldAt, news });
    return this.#went(to, passed, passed === "passed" ? shows : last?.shows);
  }

  /** Keeps how a word to `to` went, after which `shows` stands there as far as this computer knows. */
  async #went(to: WithLockScreen, passed: Passed, shows: string | undefined): Promise<void> {
    const { publicKey, lockScreen } = to;
    if (passed === "outdated") {
      this.#outdated = true;
      return;
    }
    if (passed === "gone") {
      this.#told.delete(publicKey);
      return this.#options.notices.statusOver(publicKey, lockScreen.status);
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
