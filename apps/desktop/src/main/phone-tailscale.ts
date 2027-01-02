// What this computer knows of each phone's way over Tailscale, as Settings shows it (ARCHITECTURE
// §8): whether the phone keeps this computer's address there, whether it ever came that way, and
// whether it knows this computer at a port of before. Nothing here can see whether Tailscale is on
// at the phone. The file stands outside the workspace, so no exported copy holds it.
import { readFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { findPhone, keyOfPhone, listPhones } from "@applycalm/core/paired-devices";
import { Place } from "@applycalm/core/phone-link/messages";
import { removeFilesSync, writePrivateFile } from "@applycalm/core/private-file";
import { Effect, Option, Schema } from "effect";
import type { OverTailscale } from "../shared/phones.ts";
import { isMissing } from "./file-errors.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { isTailscaleAddress } from "./phone-addresses.ts";
import type { CameTo } from "./phone-socket.ts";
import type { Workspace } from "./workspace.ts";

export const PHONE_TAILSCALE_FILE = "phone-tailscale.json";

const KnownSchema = Schema.Struct({
  /** This computer's addresses on Tailscale, as the phone keeps them. None for a phone that had
   * said nothing of them when this computer left the port it knows. */
  hosts: Schema.Array(Place.fields.hosts.value),
  port: Place.fields.port,
  /** It came over Tailscale to one of these addresses. */
  came: Schema.Boolean,
});
type Known = typeof KnownSchema.Type;
type Phones = Readonly<Record<string, Known>>;

const Kept = Schema.fromJsonString(
  Schema.Struct({ phones: Schema.Record(Schema.String, KnownSchema) }),
);
const readKept = Schema.decodeUnknownOption(Kept);
const writeKept = Schema.encodeSync(Kept);

interface PhoneTailscaleOptions {
  /** The app's data folder. */
  readonly data: string;
  readonly workspace: Workspace;
  /** Hears that more is known of a phone now. */
  readonly changed: () => void;
  /** Hears of a file that could not be read or written. The app goes on without it. */
  readonly failed: (error: unknown) => void;
}

/** Where a phone can find this computer now. The port is not known before the first code. */
interface Here {
  readonly hosts: readonly string[];
  readonly port: number | undefined;
}

const meets = (one: readonly string[], other: readonly string[]) =>
  one.some((host) => other.includes(host));

export class PhoneTailscale {
  readonly #options: PhoneTailscaleOptions;
  readonly #file: string;
  /** Written beside its place first, so a crash never leaves half a file there. */
  readonly #next: string;
  /** Each phone by its own public key in base64url. */
  readonly #phones = new Map<string, Known>();
  /** So a phone that is noted and one that is swept out never pass each other. */
  readonly #steps = oneAtATime();
  /** What the file holds, or undefined without one. A write that failed leaves it as it was, and
   * the next step writes again. */
  #inFile: string | undefined;
  /** Why the file could not be read. It stays as it is meanwhile, as it can hold phones that
   * nothing here knows, and each step reads it again. */
  #unread: unknown;

  constructor(options: PhoneTailscaleOptions) {
    this.#options = options;
    this.#file = join(options.data, PHONE_TAILSCALE_FILE);
    this.#next = `${this.#file}.next`;
    this.#read();
    if (this.#unread !== undefined) options.failed(this.#unread);
  }

  /** `phone` keeps `place`, as it says itself. */
  keeps(phone: number, { hosts: all, port }: Place): Promise<void> {
    const hosts = all.filter(isTailscaleAddress).toSorted();
    return this.#notes(phone, (before) => {
      // It said the port with them, so it knows no older one.
      if (hosts.length === 0) return before?.port === port ? before : undefined;
      // Another address is that of another account, which the phone may not be in.
      return { hosts, port, came: before?.came === true && meets(before.hosts, hosts) };
    });
  }

  /** `phone` came to this computer at `host`, so it keeps this `port`, and with it the addresses
   * it said before. */
  came(phone: number, { host, port }: CameTo): Promise<void> {
    return this.#notes(phone, (before) => {
      const known = before === undefined ? undefined : { ...before, port };
      if (!isTailscaleAddress(host)) return known;
      return { hosts: known?.hosts.includes(host) ? known.hosts : [host], port, came: true };
    });
  }

  /** This computer left `port`, where every phone so far looks for it. One that said nothing yet
   * is noted too, so it is told apart from one that is added later. */
  left(port: number): Promise<void> {
    return this.#steps.inTurn(async () => {
      await this.#readAgain();
      for (const { id } of await this.#options.workspace(listPhones)) {
        const publicKey = await this.#publicKey(id);
        if (publicKey !== undefined && !this.#phones.has(publicKey))
          this.#phones.set(publicKey, { hosts: [], port, came: false });
      }
      await this.#save();
    });
  }

  /** What is known of `phone`, or undefined once the person removed it. While this computer has no
   * address on Tailscale it is what was known last, as the phone keeps the one it had. */
  async of(phone: number, { hosts, port }: Here): Promise<OverTailscale | undefined> {
    if (this.#unread !== undefined) await this.#steps.inTurn(() => this.#readAgain());
    const publicKey = await this.#publicKey(phone);
    if (publicKey === undefined) return undefined;
    const known = this.#phones.get(publicKey);
    if (known === undefined) return "notYet";
    if (known.port !== port) return "addAgain";
    const here = hosts.filter(isTailscaleAddress);
    if (known.hosts.length === 0 || (here.length > 0 && !meets(known.hosts, here))) return "notYet";
    return known.came ? "came" : "kept";
  }

  /** Forgets the phones that the person does not allow any more. */
  sweep(): Promise<void> {
    return this.#steps.inTurn(async () => {
      await this.#readAgain();
      await this.#leaveOut();
      // A write that broke off can have left a phone beside the file.
      try {
        removeFilesSync([this.#next]);
      } catch (error) {
        this.#options.failed(error);
      }
      await this.#save();
    });
  }

  /** Puts what `next` makes of what was known of `phone` in its place. */
  #notes(phone: number, next: (before: Known | undefined) => Known | undefined): Promise<void> {
    return this.#steps.inTurn(async () => {
      await this.#readAgain();
      const publicKey = await this.#publicKey(phone);
      if (publicKey === undefined) return;
      const before = this.#phones.get(publicKey);
      const now = next(before);
      if (now === undefined) this.#phones.delete(publicKey);
      else this.#phones.set(publicKey, now);
      await this.#save();
      if (!isDeepStrictEqual(now, before)) this.#options.changed();
    });
  }

  /** The key of `phone`, or undefined once the person removed it. */
  #publicKey(phone: number): Promise<string | undefined> {
    return this.#options.workspace(
      keyOfPhone(phone).pipe(
        Effect.map((key) => Buffer.from(key).toString("base64url")),
        Effect.catchTag("PhoneNotFound", () => Effect.succeed(undefined)),
      ),
    );
  }

  /** Takes up what the file holds. What a phone said since it could not be read is newer. */
  #read(): void {
    let text: string | undefined;
    this.#unread = undefined;
    try {
      text = readFileSync(this.#file, "utf8");
    } catch (error) {
      if (!isMissing(error)) {
        this.#unread = error;
        return;
      }
    }
    this.#inFile = text;
    for (const [publicKey, known] of Object.entries(this.#phonesIn(text)))
      if (!this.#phones.has(publicKey)) this.#phones.set(publicKey, known);
  }

  /** Reads a file that could not be read before. The log has heard of it once, and hears no more
   * of it. A phone removed meanwhile stands in the file still, and goes now. */
  async #readAgain(): Promise<void> {
    if (this.#unread === undefined) return;
    this.#read();
    if (this.#unread !== undefined) return;
    await this.#leaveOut();
    await this.#save();
  }

  /** Forgets the phones the person does not allow, without the file. */
  async #leaveOut(): Promise<void> {
    for (const publicKey of this.#phones.keys()) {
      const key = Buffer.from(publicKey, "base64url");
      const phone = await this.#options.workspace(findPhone(key));
      if (phone?.removed !== false) this.#phones.delete(publicKey);
    }
  }

  /** A phone that a damaged file loses says what it keeps the next time it connects. */
  #phonesIn(text: string | undefined): Phones {
    if (text === undefined) return {};
    const kept = Option.getOrUndefined(readKept(text));
    // Said without the reason, which would quote an address into the log.
    if (kept === undefined)
      this.#options.failed(new Error(`${this.#file} does not hold what ApplyCalm keeps there.`));
    return kept?.phones ?? {};
  }

  /** What the file is to hold, or undefined where there is to be none. */
  #text(): string | undefined {
    if (this.#phones.size === 0) return undefined;
    return `${writeKept({ phones: Object.fromEntries(this.#phones) })}\n`;
  }

  /** Writes what is new, over no file that could not be read. */
  async #save(): Promise<void> {
    const text = this.#text();
    if (this.#unread !== undefined || text === this.#inFile) return;
    try {
      if (text === undefined) removeFilesSync([this.#file]);
      else {
        await writePrivateFile(this.#next, text, { flush: true });
        await rename(this.#next, this.#file);
      }
      this.#inFile = text;
    } catch (error) {
      this.#options.failed(error);
    }
  }
}
