// What this computer knows of each phone's way over Tailscale, as Settings shows it (ARCHITECTURE
// §8): whether the phone was told this computer's address there, and whether it ever came that way.
// Nothing here can see whether Tailscale is on at the phone. The file stands outside the workspace,
// so no exported copy holds it.
import { readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { findPhone, keyOfPhone } from "@applycalm/core/paired-devices";
import { Place } from "@applycalm/core/phone-link/messages";
import { removeFilesSync, writePrivateFileSync } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import type { OverTailscale } from "../shared/phones.ts";
import { isMissing } from "./file-errors.ts";
import { isTailscaleAddress } from "./phone-addresses.ts";
import type { Workspace } from "./workspace.ts";

export const PHONE_TAILSCALE_FILE = "phone-tailscale.json";

const KnownSchema = Schema.Struct({
  /** This computer's addresses on Tailscale and its port, as the phone heard them last. */
  ...Place.fields,
  /** It came over Tailscale to one of these addresses. */
  came: Schema.Boolean,
});
type Known = typeof KnownSchema.Type;

const Kept = Schema.fromJsonString(
  Schema.Struct({ phones: Schema.Record(Schema.String, KnownSchema) }),
);
const readKept = Schema.decodeUnknownOption(Kept);
const writeKept = Schema.encodeSync(Kept);

interface PhoneTailscaleOptions {
  /** The app's data folder. */
  readonly data: string;
  readonly workspace: Workspace;
  /** Hears of a file that could not be read or written. The app goes on without it. */
  readonly failed: (error: unknown) => void;
}

const meets = (one: readonly string[], other: readonly string[]) =>
  one.some((host) => other.includes(host));

export class PhoneTailscale {
  readonly #options: PhoneTailscaleOptions;
  readonly #file: string;
  /** Each phone by its own public key in base64url. */
  readonly #phones: Map<string, Known>;

  constructor(options: PhoneTailscaleOptions) {
    this.#options = options;
    this.#file = join(options.data, PHONE_TAILSCALE_FILE);
    this.#phones = new Map(Object.entries(this.#read()));
  }

  /** `phone` heard where this computer is, on a connection `over` Tailscale or another way. */
  async heard(phone: number, { hosts: all, port }: Place, over: boolean): Promise<void> {
    const hosts = all.filter(isTailscaleAddress).toSorted();
    // While Tailscale is off here the phone keeps what it was told before (kept-after.ts).
    if (hosts.length === 0) return;
    const publicKey = await this.#publicKey(phone);
    const before = this.#phones.get(publicKey);
    // Another address is that of another account, which the phone may not be in.
    const came = over || (before?.came === true && meets(before.hosts, hosts));
    const now: Known = { hosts, port, came };
    if (JSON.stringify(now) === JSON.stringify(before)) return;
    this.#phones.set(publicKey, now);
    this.#save();
  }

  /** What is known of `phone` now that this computer is at `place`, or null while it has no address
   * on Tailscale there. */
  async of(phone: number, place: Place): Promise<OverTailscale | null> {
    const hosts = place.hosts.filter(isTailscaleAddress);
    if (hosts.length === 0) return null;
    const known = this.#phones.get(await this.#publicKey(phone));
    if (known === undefined || known.port !== place.port || !meets(known.hosts, hosts))
      return "notYet";
    return known.came ? "came" : "told";
  }

  /** Forgets the phones that the person does not allow any more. */
  async sweep(): Promise<void> {
    const before = this.#phones.size;
    for (const publicKey of this.#phones.keys()) {
      const key = Buffer.from(publicKey, "base64url");
      const phone = await this.#options.workspace(findPhone(key));
      if (phone?.removed !== false) this.#phones.delete(publicKey);
    }
    if (this.#phones.size < before) this.#save();
  }

  async #publicKey(phone: number): Promise<string> {
    const key = await this.#options.workspace(keyOfPhone(phone));
    return Buffer.from(key).toString("base64url");
  }

  /** A phone this misses is told the address again the next time it connects. */
  #read(): Readonly<Record<string, Known>> {
    try {
      return Option.getOrUndefined(readKept(readFileSync(this.#file, "utf8")))?.phones ?? {};
    } catch (error) {
      if (!isMissing(error)) this.#options.failed(error);
      return {};
    }
  }

  #save(): void {
    const next = `${this.#file}.next`;
    try {
      if (this.#phones.size === 0) return removeFilesSync([this.#file]);
      const text = writeKept({ phones: Object.fromEntries(this.#phones) });
      // Written beside its place first, so a crash never leaves half a file there.
      writePrivateFileSync(next, Buffer.from(`${text}\n`));
      renameSync(next, this.#file);
    } catch (error) {
      this.#options.failed(error);
    }
  }
}
