// Notifications on a phone whose app is closed (docs/ARCHITECTURE.md §8), for the phones whose
// person turned them on there. Each names one application and what it waits on, once, in the
// phone's language. None goes out while the person sees the same here or in the phone's open app.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import type { Attention } from "@applycalm/core/attention";
import { findPhone, keyOfPhone } from "@applycalm/core/paired-devices";
import type { NoticesSet, NoticesWay } from "@applycalm/core/phone-link/notices";
import { resting } from "@applycalm/core/settle";
import type { Notice } from "@applycalm/server-contract/sent";
import type { i18n, TFunction } from "i18next";
import { languageOfTag } from "../shared/languages.ts";
import type { PhoneNoticesGo } from "../shared/phones.ts";
import { type Asker, checkStill, Refused } from "./asker.ts";
import { besideKind, type Named, noticeWords } from "./notice-words.ts";
import { type Again, type Notices, oldNews, twice } from "./notices.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import {
  keepWays,
  type KeptWay,
  type PhoneWays,
  sameWay,
  sameWords,
  showing,
  tookOffIn,
  type ToPhone,
  waysIn,
  type WithLockScreen,
} from "./phone-notice-file.ts";
import type { Passed, PassOn } from "./server-notices.ts";
import type { WaitsNow } from "./waits-now.ts";
import type { Workspace } from "./workspace.ts";

/** How long the person who sees it for themselves has, before the phone tells them. */
export const SEES_MS = 61_000;
/** The waits before one that did not get through is sent again. */
const AGAIN_MS = [10_000, 60_000] as const;

type Words = typeof Notice.Type;

export interface PhoneNoticesOptions extends Again {
  /** The app's data folder, which holds the ways to the phones. */
  readonly data: string;
  readonly workspace: Workspace;
  readonly waits: WaitsNow;
  readonly passOn: PassOn;
  readonly text: i18n;
  /** Whether Phone access is on. */
  readonly phonesOn: () => boolean;
  /** Whether the person is at this computer with the app in front, or has a phone's app open. */
  readonly sees: () => boolean;
  /** Runs `then` in `ms`, unless the app closed by then. */
  readonly after: (then: () => void, ms: number) => void;
  /** Hears that what Settings shows of a phone changed. */
  readonly changed: () => void;
}

export class PhoneNotices implements Pick<Notices, "changed"> {
  readonly #options: PhoneNoticesOptions;
  readonly #check: Notices["changed"];
  #ways: PhoneWays = new Map();
  /** The ways as the file has them, which are others only where it could not be written. */
  #written: PhoneWays = this.#ways;
  /** The phones whose last notification did not get through, and why. */
  readonly #failing = new Map<string, Exclude<PhoneNoticesGo, "on">>();
  readonly #looks = oneAtATime();
  readonly #saves = oneAtATime();
  /** What each application waited on that needs no notification any more. */
  readonly #told = new Map<number, Set<string>>();
  /** What the person sees for themselves, and whether they had their time for it. */
  readonly #seen = new Map<number, { readonly key: string; over: boolean }>();
  /** What the newest notification of each application is about, while it still waits on that. */
  readonly #about = new Map<number, string>();
  readonly #underWay = new Set<Promise<void>>();
  readonly #listeners = new Set<() => void>();
  /** The statuses that still stand on phones the person removed. */
  readonly #left = new Map<string, WithLockScreen>();

  constructor(options: PhoneNoticesOptions) {
    this.#options = options;
    this.#check = twice(options, (application, stopped) =>
      this.#looks.inTurn(() => this.#look(application)).catch(stopped),
    );
  }

  /** `changed` is called as the way to a phone changed, or how the last notification went. */
  listen(changed: () => void): void {
    this.#listeners.add(changed);
  }

  #changed(): void {
    this.#options.changed();
    for (const changed of this.#listeners) changed();
  }

  /** Reads the ways as the app starts. What waits by then is old, and no notification tells of it. */
  async begin(): Promise<void> {
    const { data, failed } = this.#options;
    try {
      await this.#saves.inTurn(async () => {
        const kept = await waysIn(data);
        this.#written = kept;
        // None is used before the app knows which phones the person still allows.
        const allowed = new Set((await this.#phones(kept)).values());
        for (const [publicKey, { reached }] of kept)
          if (allowed.has(publicKey) && !reached) this.#failing.set(publicKey, "failing");
        this.#ways = kept;
        await this.#leaves(allowed);
      });
    } catch (error) {
      // Each phone hands its way over again as it calls, and that writes the file anew.
      failed(error);
    }
    if (this.#ways.size > 0) await this.#countOld();
  }

  /** Tells the phones of what `application` waits on since its last change, once. */
  changed(application: number): Promise<void> {
    return this.#check(application);
  }

  /** Keeps the way to the phone that asks, or none for a phone that wants no more. */
  async set(given: NoticesWay | null, asker: Asker): Promise<typeof NoticesSet.Type> {
    checkStill(asker);
    if (asker.phone === undefined) throw new Refused("Only a phone hands over the way to it.");
    const key = await this.#options.workspace(keyOfPhone(asker.phone));
    const publicKey = Buffer.from(key).toString("base64url");
    const before = this.#ways.get(publicKey);
    return { ...(await this.#sets(publicKey, given, asker)), ...tookOffIn(before) };
  }

  /** Tries a new way at once with a first notification, so the person sees whether it works. */
  async #sets(
    publicKey: string,
    given: NoticesWay | null,
    asker: Asker,
  ): Promise<typeof NoticesSet.Type> {
    if (given === null) {
      await this.#saves.inTurn(() => this.#forget([publicKey]));
      return { reached: false };
    }
    if (this.#ways.size === 0) await this.#looks.inTurn(() => this.#countOld());
    const before = this.#ways.get(publicKey);
    const known = before !== undefined && sameWay(before, given);
    if (!known || !sameWords(before, given))
      await this.#keep(
        publicKey,
        { ...given, ...tookOffIn(before), reached: known && before.reached },
        asker,
      );
    const failing = this.#failing.get(publicKey);
    // While the first try is still under way, it is not known yet.
    if (known && before.reached && failing === undefined) return { reached: true };
    if (failing === "outdated") return { reached: false, outdated: true };
    const t = this.#wordsFor(given);
    const first = { title: t("notice.phoneOn"), body: t("notice.phoneOnHelp"), replaces: "on" };
    const passed = await this.#pass(publicKey, given, first);
    return { reached: passed === "passed", ...(passed === "outdated" ? { outdated: true } : {}) };
  }

  /** Deletes the ways to phones the person does not allow any more. */
  sweep(): Promise<void> {
    // In turn, so it also finds the way of a phone that was being written as the person removed it.
    return this.#saves.inTurn(async () => {
      await this.#leaves(new Set((await this.#phones(this.#ways)).values()));
    });
  }

  /** The phones that get notifications this way, and how the last one went. */
  async standing(): Promise<ReadonlyMap<number, PhoneNoticesGo>> {
    const phones = await this.#phones(this.#ways);
    return new Map([...phones].map(([id, key]) => [id, this.#failing.get(key) ?? "on"] as const));
  }

  /** The phones the person allows that have a status on their lock screen, by the phone's id. */
  async lockScreens(): Promise<ReadonlyMap<number, WithLockScreen>> {
    const phones = await this.#phones(this.#ways);
    const stand = [...phones].flatMap(([id, publicKey]) =>
      showing(publicKey, this.#ways.get(publicKey)).map((to) => [id, to] as const),
    );
    return new Map(stand);
  }

  /** The statuses that still stand on phones the person removed since the app started. */
  leftOn(): readonly WithLockScreen[] {
    return [...this.#left.values()];
  }

  /** The id of the phone `to`, if the person still allows it and it still has this status. */
  async stillStands(to: WithLockScreen): Promise<number | undefined> {
    const phone = await this.#phone(to.publicKey);
    return this.#keptOf(to) === undefined ? undefined : phone?.id;
  }

  /** The way of `to` as it is kept now, unless the phone handed over another way or status since. */
  #keptOf({ publicKey, way, lockScreen }: WithLockScreen): KeptWay | undefined {
    const kept = this.#ways.get(publicKey);
    if (kept === undefined || !sameWay(kept, way)) return undefined;
    return kept.lockScreen?.status === lockScreen.status ? kept : undefined;
  }

  /** Forgets the status of `to`, which this computer took off its lock screen or which is gone. */
  statusOver(to: WithLockScreen, how: "tookOff" | "gone"): Promise<void> {
    return this.#saves.inTurn(async () => {
      const { publicKey, lockScreen } = to;
      if (this.#left.get(publicKey) === to) this.#left.delete(publicKey);
      const kept = this.#keptOf(to);
      if (kept === undefined) return;
      const { lockScreen: _over, ...rest } = kept;
      const way = how === "tookOff" ? { ...rest, tookOff: lockScreen.status } : rest;
      this.#ways = new Map(this.#ways).set(publicKey, way);
      await this.#write(this.#ways);
    });
  }

  /** Keeps that this app is too old for the server, as the lock screen of `to` heard. */
  tooOld({ publicKey, way }: ToPhone): Promise<void> {
    return this.#saves.inTurn(() => this.#went(publicKey, way, "outdated"));
  }

  /** Ends once every look and every try so far has ended. */
  async idle(): Promise<void> {
    await this.#looks.idle();
    await Promise.all(this.#underWay);
  }

  /** The phone of this public key, while the person allows it. */
  async #phone(publicKey: string) {
    const phone = await this.#options.workspace(findPhone(Buffer.from(publicKey, "base64url")));
    return phone?.removed === false ? phone : undefined;
  }

  /** The public key of each phone of `ways` that the person still allows, by its id. */
  async #phones(ways: PhoneWays): Promise<ReadonlyMap<number, string>> {
    const phones = new Map<number, string>();
    for (const publicKey of ways.keys()) {
      const phone = await this.#phone(publicKey);
      if (phone !== undefined) phones.set(phone.id, publicKey);
    }
    return phones;
  }

  #keep(publicKey: string, way: KeptWay, asker: Asker): Promise<void> {
    return this.#saves.inTurn(async () => {
      // The person can have removed the phone since it asked.
      checkStill(asker);
      const ways = new Map(this.#ways).set(publicKey, way);
      await this.#write(ways);
      this.#ways = ways;
      this.#left.delete(publicKey);
      this.#changed();
    });
  }

  /** One step of `#saves`, which forgets every phone but the `allowed` ones. */
  #leaves(allowed: ReadonlySet<string>): Promise<void> {
    const removed = [...this.#ways].filter(([publicKey]) => !allowed.has(publicKey));
    for (const to of removed.flatMap(([publicKey, way]) => showing(publicKey, way)))
      this.#left.set(to.publicKey, to);
    return this.#forget(removed.map(([publicKey]) => publicKey));
  }

  /** One step of `#saves`. Nothing goes to `phones` from here on, also where the file stays as it is. */
  async #forget(phones: readonly string[]): Promise<void> {
    if (phones.some((publicKey) => this.#ways.has(publicKey))) {
      const ways = new Map(this.#ways);
      for (const publicKey of phones) {
        ways.delete(publicKey);
        this.#failing.delete(publicKey);
      }
      this.#ways = ways;
      this.#changed();
    }
    if (this.#written !== this.#ways) await this.#write(this.#ways);
  }

  async #write(ways: PhoneWays): Promise<void> {
    await keepWays(this.#options.data, ways);
    this.#written = ways;
  }

  async #countOld(): Promise<void> {
    const { workspace } = this.#options;
    for (const { id, status } of await workspace(listApplications)) {
      if (!AT_WORK.includes(status)) continue;
      for (const key of await workspace(oldNews(id))) this.#count(id, key);
    }
  }

  #count(application: number, key: string): void {
    this.#seen.delete(application);
    this.#told.set(application, (this.#told.get(application) ?? new Set<string>()).add(key));
  }

  async #look(application: number): Promise<void> {
    if (this.#ways.size === 0) return;
    const { waits: waitsOf, sees, phonesOn } = this.#options;
    const found = await waitsOf(application);
    const waits = found?.page === "taken" ? undefined : found;
    if (this.#about.get(application) !== waits?.key) this.#about.delete(application);
    if (waits === undefined || this.#told.get(application)?.has(waits.key) === true) return;
    const shown = this.#seen.get(application)?.key === waits.key;
    if (sees() && !this.#hadTime(application, waits.key)) return;
    const named = await this.#nameOf(application);
    // They saw it and put it aside. Something new brings an application back from there by itself.
    const done = shown && (await this.#rests(application));
    this.#count(application, waits.key);
    if (phonesOn() && !sees() && !done) this.#tell(application, waits, named);
  }

  async #rests(application: number): Promise<boolean> {
    return (await this.#options.workspace(resting)).has(application);
  }

  /** Whether the person had their time to see that `application` waits on `key`. It begins now. */
  #hadTime(application: number, key: string): boolean {
    const seen = this.#seen.get(application);
    if (seen?.key === key) return seen.over;
    const now = { key, over: false };
    this.#seen.set(application, now);
    this.#options.after(() => {
      now.over = true;
      void this.changed(application);
    }, SEES_MS);
    return false;
  }

  async #nameOf(application: number): Promise<Named> {
    const all = await this.#options.workspace(listApplications);
    const { roleTitle: role = null, company = null } =
      all.find(({ id }) => id === application) ?? {};
    return { role, company };
  }

  #wordsFor({ language }: NoticesWay): TFunction {
    const { text } = this.#options;
    // A phone app newer than this one can speak a language this one has no words in.
    return text.getFixedT(languageOfTag(language) ?? text.language);
  }

  #tell(application: number, waits: Attention, named: Named): void {
    this.#about.set(application, waits.key);
    const { phonesOn, sees } = this.#options;
    const still = async () =>
      !(await this.#rests(application)) &&
      this.#about.get(application) === waits.key &&
      phonesOn() &&
      !sees();
    for (const [publicKey, way] of this.#ways) {
      const words = noticeWords(
        this.#wordsFor(way),
        { kind: waits.kind, ...besideKind(waits) },
        named,
      );
      const notice = {
        ...words,
        application: String(application),
        replaces: `application-${application}`,
      };
      this.#sends({ publicKey, way }, notice, still);
    }
  }

  /** Sends `notice` now, and later again where it does not get through and `still` says so. */
  #sends(to: ToPhone, notice: Words, still: () => Promise<boolean>, tried = 0): void {
    const { publicKey, way } = to;
    const sending = (async () => {
      if (tried > 0 && !(await still())) return;
      const allowed = (await this.#phone(publicKey)) !== undefined;
      const kept = this.#ways.get(publicKey);
      // A way the phone handed over since then is of a person who knows of what waits.
      if (!allowed || kept === undefined || !sameWay(kept, way)) return;
      // An app too old for the server stays so until it is updated, which starts it anew.
      if (this.#failing.get(publicKey) === "outdated") return;
      const passed = await this.#pass(publicKey, way, notice);
      const again = AGAIN_MS[tried];
      if (typeof passed === "string" || again === undefined) return;
      const wait = Math.max(again, passed.wait);
      this.#options.after(() => this.#sends(to, notice, still, tried + 1), wait);
    })().catch(this.#options.failed);
    this.#underWay.add(sending);
    void sending.then(() => this.#underWay.delete(sending));
  }

  /** Tries `notice` once, and keeps what that says of the way to the phone. */
  async #pass(publicKey: string, way: NoticesWay, notice: Words): Promise<Passed> {
    const passed = await this.#options.passOn(way, notice);
    await this.#saves.inTurn(() => this.#went(publicKey, way, passed));
    return passed;
  }

  /** One step of `#saves`, so it finds a way that was being kept as the answer came. */
  async #went(publicKey: string, way: NoticesWay, passed: Passed): Promise<void> {
    const kept = this.#ways.get(publicKey);
    // The phone handed over another way meanwhile, or wants none.
    if (kept === undefined || !sameWay(kept, way)) return;
    // The lock screen has an address of its own, which can still be good.
    if (passed === "gone" && kept.lockScreen === undefined) return this.#forget([publicKey]);
    const now = passed === "passed" || passed === "outdated" ? passed : "failing";
    const reached = now === "passed";
    if (now !== (this.#failing.get(publicKey) ?? "passed")) {
      if (reached) this.#failing.delete(publicKey);
      else this.#failing.set(publicKey, now);
      this.#changed();
    }
    if (kept.reached === reached) return;
    this.#ways = new Map(this.#ways).set(publicKey, { ...kept, reached });
    await this.#write(this.#ways);
  }
}
