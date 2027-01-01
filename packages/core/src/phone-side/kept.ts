// What the phone keeps of its computer: the phone's own private key, the computer's key and where
// it was last. It stays in the system's own safe and never leaves the phone.
import { Place } from "../phone-link/messages.ts";
import { PhoneName } from "../phone-link/phone-name.ts";
import { MeetKey } from "@applycalm/server-contract/meeting";
import { Option, Schema } from "effect";

/** One text in the phone's safe, which is Keychain on an iPhone and Keystore on Android. */
export interface SafeBox {
  readonly read: () => Promise<string | null>;
  readonly write: (text: string) => Promise<void>;
  readonly remove: () => Promise<void>;
}

const Key = Schema.Uint8ArrayFromBase64Url.check(Schema.isBetweenLength(32, 32));
const Kept = Schema.Struct({
  ownKey: Schema.RedactedFromValue(Key),
  key: Key,
  ...Place.fields,
  /** What the computer calls itself, once it said so. */
  name: Schema.optionalKey(PhoneName),
  /** The address of its own network where the phone last reached it. Through the server the computer
   * can say those of another network, and come home again. */
  home: Schema.optionalKey(Place.fields.hosts.value),
  /** The keys for meeting it at ApplyCalm's own server, the latest first. The others go once the
   * computer says with which one it waits (kept-after.ts). */
  meet: Schema.optionalKey(Schema.Array(MeetKey)),
});
export type Kept = typeof Kept.Type;

const Written = Schema.fromJsonString(Kept);
const decode = Schema.decodeUnknownOption(Written);
const encode = Schema.encodeUnknownOption(Written);

export class KeptComputer {
  readonly #box: SafeBox;
  /** The use of the safe that came last. The next one waits for it, so the last one counts. */
  #last: Promise<unknown> = Promise.resolve();
  /** What the safe was handed last, and whether it took it. */
  #held: { readonly text: string; readonly taken: Promise<boolean> } | undefined;

  constructor(box: SafeBox) {
    this.#box = box;
  }

  /** The computer, or undefined when the phone has none. The schema's own error would quote a key. */
  async read(): Promise<Kept | undefined> {
    const text = await this.#next(() => this.#box.read());
    if (text === null) return undefined;
    const kept = decode(text);
    if (Option.isNone(kept)) throw new Error("What the phone kept of its computer is damaged.");
    this.#held = { text, taken: Promise.resolve(true) };
    return kept.value;
  }

  /** Whether the safe holds `kept` now. It is written where the safe does not hold it yet, or
   * refused it before. */
  async write(kept: Kept): Promise<boolean> {
    const text = encode(kept);
    if (Option.isNone(text)) throw new Error("The computer does not match its schema.");
    if (this.#held?.text === text.value) return this.#held.taken;
    const held = { text: text.value, taken: this.#takes(text.value) };
    this.#held = held;
    const taken = await held.taken;
    if (!taken && this.#held === held) this.#held = undefined;
    return taken;
  }

  async #takes(text: string): Promise<boolean> {
    const [{ status }] = await Promise.allSettled([this.#next(() => this.#box.write(text))]);
    return status === "fulfilled";
  }

  forget(): Promise<void> {
    this.#held = undefined;
    return this.#next(() => this.#box.remove());
  }

  /** When everything asked until now is done, or the safe refused it. */
  async settled(): Promise<void> {
    await this.#last;
  }

  #next<T>(use: () => Promise<T>): Promise<T> {
    const done = this.#last.then(use);
    this.#last = Promise.allSettled([done]);
    return done;
  }
}
