// What this computer knows of each phone's way over Tailscale, as Settings shows it (ARCHITECTURE
// §8): whether the phone keeps this computer's address there, and whether it ever came that way.
// Nothing here can see whether Tailscale is on at the phone. The file stands outside the workspace,
// so no exported copy holds it.
import { readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { findPhone, keyOfPhone } from "@applycalm/core/paired-devices";
import { Place } from "@applycalm/core/phone-link/messages";
import { removeFilesSync, writePrivateFileSync } from "@applycalm/core/private-file";
import { Effect, Option, Schema } from "effect";
import type { OverTailscale } from "../shared/phones.ts";
import { isMissing } from "./file-errors.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { isTailscaleAddress } from "./phone-addresses.ts";
import type { Workspace } from "./workspace.ts";

export const PHONE_TAILSCALE_FILE = "phone-tailscale.json";

const KnownSchema = Schema.Struct({
  /** This computer's addresses on Tailscale and its port, as the phone keeps them. */
  ...Place.fields,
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
  /** Each phone by its own public key in base64url. */
  readonly #phones: Map<string, Known>;
  /** So a phone that is noted and one that is swept out never pass each other. */
  readonly #steps = oneAtATime();
  /** What the file holds, or undefined without one. A write that failed leaves it as it was, and
   * the next step writes again. */
  #inFile: string | undefined;

  constructor(options: PhoneTailscaleOptions) {
    this.#options = options;
    this.#file = join(options.data, PHONE_TAILSCALE_FILE);
    this.#inFile = this.#read();
    this.#phones = new Map(Object.entries(this.#phonesIn(this.#inFile)));
  }

  /** `phone` keeps `place`, as it says itself or as it came there `over` Tailscale. */
  heard(phone: number, { hosts: all, port }: Place, over: boolean): Promise<void> {
    return this.#steps.inTurn(async () => {
      const hosts = all.filter(isTailscaleAddress).toSorted();
      const publicKey = await this.#publicKey(phone);
      if (hosts.length === 0 || publicKey === undefined) return;
      const before = this.#phones.get(publicKey);
      // Another address is that of another account, which the phone may not be in.
      const came = over || (before?.came === true && meets(before.hosts, hosts));
      const now: Known = { hosts, port, came };
      this.#phones.set(publicKey, now);
      if (this.#text() !== this.#inFile) this.#save();
      if (JSON.stringify(now) !== JSON.stringify(before)) this.#options.changed();
    });
  }

  /** What is known of `phone`, or undefined once the person removed it. While this computer has no
   * address on Tailscale it is what was known last, as the phone keeps the one it had. */
  async of(phone: number, { hosts, port }: Here): Promise<OverTailscale | undefined> {
    const publicKey = await this.#publicKey(phone);
    if (publicKey === undefined) return undefined;
    const known = this.#phones.get(publicKey);
    const here = hosts.filter(isTailscaleAddress);
    if (known === undefined || known.port !== port) return "notYet";
    if (here.length > 0 && !meets(known.hosts, here)) return "notYet";
    return known.came ? "came" : "kept";
  }

  /** Forgets the phones that the person does not allow any more. */
  sweep(): Promise<void> {
    return this.#steps.inTurn(async () => {
      for (const publicKey of this.#phones.keys()) {
        const key = Buffer.from(publicKey, "base64url");
        const phone = await this.#options.workspace(findPhone(key));
        if (phone?.removed !== false) this.#phones.delete(publicKey);
      }
      // Always, as a write that broke off can have left a phone beside the file.
      this.#save();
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

  #read(): string | undefined {
    try {
      return readFileSync(this.#file, "utf8");
    } catch (error) {
      if (!isMissing(error)) this.#options.failed(error);
      return undefined;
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

  #save(): void {
    const text = this.#text();
    // Written beside its place first, so a crash never leaves half a file there.
    const next = `${this.#file}.next`;
    try {
      if (text === undefined) removeFilesSync([this.#file, next]);
      else {
        writePrivateFileSync(next, Buffer.from(text));
        renameSync(next, this.#file);
      }
      this.#inFile = text;
    } catch (error) {
      this.#options.failed(error);
    }
  }
}
