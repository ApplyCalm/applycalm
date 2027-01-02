// How a phone away from home reaches this computer: both open a socket at ApplyCalm's own server,
// which joins the two (docs/ARCHITECTURE.md §8). It is off until the person turns it on, and
// nothing else needs it. The two find each other by a key for each phone, which the phone hears
// over its encrypted connection. One that is a day old is replaced as its phone connects, so a copy
// of this computer's data from before that opens nothing.
import { createHash, randomBytes } from "node:crypto";
import { findPhone, keyOfPhone } from "@applycalm/core/paired-devices";
import { type MeetKey, phonesKey } from "@applycalm/server-contract/meeting";
import { Effect, Redacted } from "effect";
import { type AtServer, MeetingLine } from "./meeting-line.ts";
import type { AwayTrouble } from "../shared/phones.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { keepKeys, type Keys, keysIn, type PhoneKeys } from "./phone-meeting-file.ts";
import type { Caller, Visit } from "./phone-socket.ts";
import type { Workspace } from "./workspace.ts";

/** How old a key may be as its phone connects, from when this computer made it. */
export const KEY_LASTS_MS = 24 * 60 * 60_000;

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
const newKey = (): MeetKey => Redacted.make(randomBytes(32).toString("base64url"));
/** The one that Settings shows comes first. */
const TROUBLES = [
  ["outdated", "outdated"],
  ["replaced", "replaced"],
  ["away", "noServer"],
] as const;
const same = (one: MeetKey, other: MeetKey) => Redacted.value(one) === Redacted.value(other);
/** One from later than now was kept while the clock was wrong, and its age is unknown. */
const lasts = (at: number, now = Date.now()) => at <= now && now - at < KEY_LASTS_MS;
/** What the phone gets of `key`. */
const forPhone = (key: MeetKey) => phonesKey(key, sha256);

export interface MeetingOptions {
  /** The app's data folder, which holds the keys. */
  readonly data: string;
  readonly workspace: Workspace;
  readonly server: AtServer;
  /** Whether the person has this on, also while no key can be read. */
  readonly wanted: () => boolean;
  /** Meets a phone that came, which has to be the one of this public key. */
  readonly meet: (caller: Caller, publicKey: string) => Visit;
  readonly failed: (error: unknown) => void;
  /** Hears that `trouble` or a phone that can come this way may be another one now. */
  readonly changed: () => void;
}

export class PhoneMeeting {
  readonly #options: MeetingOptions;
  /** Each change of the keys, which ends once the file holds it. */
  readonly #saves = oneAtATime();
  readonly #lines = new Map<string, MeetingLine>();
  /** Nothing until the file is read. */
  #keys: PhoneKeys | undefined;
  #on = false;
  /** Whether the last start failed, which is said once however often it is tried. */
  #failing = false;

  constructor(options: MeetingOptions) {
    this.#options = options;
  }

  /**
   * Waits at the server from now on, for each phone that keeps a key and is still allowed. Where the
   * keys cannot be read now it stays off, and the next call of this tries again. It answers whether
   * the wait began with this call, as a phone that connected before that heard of no key.
   */
  start(): Promise<boolean> {
    return this.#saves.inTurn(async () => {
      if (this.#on) return false;
      try {
        this.#keys = undefined;
        const keys = await this.#leaveOut();
        this.#fails(false);
        this.#on = true;
        for (const publicKey of keys.keys()) this.#wait(publicKey);
        return true;
      } catch (error) {
        if (!this.#failing) this.#options.failed(error);
        this.#fails(true);
        return false;
      }
    });
  }

  #fails(failing: boolean): void {
    if (failing === this.#failing) return;
    this.#failing = failing;
    this.#options.changed();
  }

  /** What keeps every phone, or some of them, from coming this way now. */
  get trouble(): AwayTrouble | undefined {
    if (this.#failing) return "unread";
    const states = new Set([...this.#lines.values()].map(({ state }) => state));
    return TROUBLES.find(([state]) => states.has(state))?.[1];
  }

  /** Whether this waits at the server now, for the phones that keep a key. */
  get waits(): boolean {
    return this.#on;
  }

  /** Whether `phone` keeps a key and can come this way while this waits. Nothing once the person
   * removed it. */
  async knows(phone: number): Promise<boolean | undefined> {
    const key = await this.#options.workspace(
      keyOfPhone(phone).pipe(Effect.catchTag("PhoneNotFound", () => Effect.succeed(undefined))),
    );
    if (key === undefined) return undefined;
    return this.#keys?.get(Buffer.from(key).toString("base64url"))?.kept !== undefined;
  }

  /** Leaves the server. The keys stay for the next start. */
  stop(): void {
    this.#on = false;
    this.#failing = false;
    for (const line of this.#lines.values()) line.close();
    this.#lines.clear();
  }

  /** Leaves the server, and deletes the keys. Each phone hears of it on its next connection. */
  forget(): Promise<void> {
    this.stop();
    return this.#saves.inTurn(() => this.#keep(new Map()));
  }

  /** Forgets the phones that the person does not allow any more. */
  sweep(): Promise<void> {
    return this.#saves.inTurn(async () => {
      await this.#leaveOut();
    });
  }

  /** Looks whether the server still knows this computer. */
  look(): void {
    for (const line of this.#lines.values()) line.look();
  }

  /** Tries again at once, on another network. */
  hurry(): void {
    for (const line of this.#lines.values()) line.hurry();
  }

  /** The key that `phone` is to keep, `null` while the person has this off, or nothing where no key
   * can be read or written now. */
  keyFor(phone: number): Promise<MeetKey | null | undefined> {
    return this.#saves.inTurn(async () => {
      if (!this.#options.wanted()) return null;
      if (!this.#on) return undefined;
      const publicKey = await this.#publicKey(phone);
      const { kept, offered } = this.#keys?.get(publicKey) ?? {};
      const latest = offered ?? kept;
      if (latest !== undefined && lasts(latest.at)) return forPhone(latest.key);
      const next = { key: newKey(), at: Date.now() };
      if (await this.#set(publicKey, { ...(kept === undefined ? {} : { kept }), offered: next }))
        return forPhone(next.key);
      return kept === undefined ? undefined : forPhone(kept.key);
    });
  }

  /** The phone keeps `key`. This computer waits with its own part from now on, and says so. */
  kept(phone: number, key: MeetKey): Promise<boolean> {
    return this.#saves.inTurn(async () => {
      if (!this.#on) return false;
      const publicKey = await this.#publicKey(phone);
      const { kept, offered } = this.#keys?.get(publicKey) ?? {};
      if (offered === undefined) return kept !== undefined && same(forPhone(kept.key), key);
      if (!same(forPhone(offered.key), key)) return false;
      const saved = await this.#set(publicKey, { kept: offered });
      // The person can turn this off while the file is written.
      if (!saved || !this.#on) return false;
      this.#wait(publicKey);
      this.#options.changed();
      return true;
    });
  }

  /** The keys. After a damaged file each phone gets a new one the next time it is near. */
  async #read(): Promise<PhoneKeys> {
    const { data, failed } = this.#options;
    return (this.#keys ??= await keysIn(data, failed));
  }

  async #publicKey(phone: number): Promise<string> {
    const key = await this.#options.workspace(keyOfPhone(phone));
    return Buffer.from(key).toString("base64url");
  }

  /** Waits for a phone with the key it keeps. One that was offered a key and said nothing of it can
   * be an older app, which knows of no server. */
  #wait(publicKey: string): void {
    const key = this.#keys?.get(publicKey)?.kept?.key;
    if (key === undefined) return;
    const line = this.#lines.get(publicKey);
    if (line !== undefined) return line.use(key);
    const { server, failed, changed, meet } = this.#options;
    const options = { server, failed, changed, key };
    this.#lines.set(
      publicKey,
      new MeetingLine({ ...options, meet: (caller) => meet(caller, publicKey) }),
    );
  }

  /** Keeps what `publicKey` has now, and answers whether the file holds it. A phone at home needs
   * none of this, so its connection goes on without. */
  async #set(publicKey: string, keys: Keys): Promise<boolean> {
    try {
      await this.#keep(new Map([...(await this.#read()), [publicKey, keys]]));
      return true;
    } catch (error) {
      this.#options.failed(error);
      return false;
    }
  }

  async #keep(keys: PhoneKeys): Promise<void> {
    await keepKeys(this.#options.data, keys);
    this.#keys = keys;
  }

  /** Forgets the phones the person does not allow, and answers what is left. */
  async #leaveOut(): Promise<PhoneKeys> {
    const all = await this.#read();
    const allowed = new Map<string, Keys>();
    for (const [publicKey, keys] of all) {
      const phone = await this.#options.workspace(findPhone(Buffer.from(publicKey, "base64url")));
      const line = this.#lines.get(publicKey);
      if (phone?.removed === false) allowed.set(publicKey, keys);
      else if (line !== undefined) {
        line.close();
        this.#lines.delete(publicKey);
        // What kept that phone from coming keeps nobody now.
        this.#options.changed();
      }
    }
    if (allowed.size < all.size) await this.#keep(allowed);
    return allowed;
  }
}
