// What the phone keeps of its computer: the phone's own private key, the computer's key and where
// it was last. It stays in the system's own safe and never leaves the phone.
import { Place } from "@applycalm/core/phone-link/messages";
import { PhoneName } from "@applycalm/core/phone-link/phone-name";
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
});
export type Kept = typeof Kept.Type;

const Written = Schema.fromJsonString(Kept);
const decode = Schema.decodeUnknownOption(Written);
const encode = Schema.encodeUnknownOption(Written);

export class KeptComputer {
  readonly #box: SafeBox;
  /** The use of the safe that came last. The next one waits for it, so the last one counts. */
  #last: Promise<unknown> = Promise.resolve();

  constructor(box: SafeBox) {
    this.#box = box;
  }

  /** The computer, or undefined when the phone has none. The schema's own error would quote a key. */
  async read(): Promise<Kept | undefined> {
    const text = await this.#next(() => this.#box.read());
    if (text === null) return undefined;
    const kept = decode(text);
    if (Option.isNone(kept)) throw new Error("What the phone kept of its computer is damaged.");
    return kept.value;
  }

  async write(kept: Kept): Promise<void> {
    const text = encode(kept);
    if (Option.isNone(text)) throw new Error("The computer does not match its schema.");
    await this.#next(() => this.#box.write(text.value));
  }

  forget(): Promise<void> {
    return this.#next(() => this.#box.remove());
  }

  #next<T>(use: () => Promise<T>): Promise<T> {
    const done = this.#last.then(use);
    this.#last = Promise.allSettled([done]);
    return done;
  }
}
