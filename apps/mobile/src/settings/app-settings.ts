// The person's choices on this phone: the language, light or dark, what the lock screen shows and
// whether notifications come while the app is closed. They stay on the phone.
import { Option, Schema } from "effect";
import { LANGUAGES } from "../languages.ts";
import type { SafeBox } from "@applycalm/core/phone-side/kept";

const Choices = Schema.Struct({
  language: Schema.Literals(["system", ...LANGUAGES]),
  appearance: Schema.Literals(["system", "light", "dark"]),
  /** Whether an iPhone's lock screen shows what works and what waits. Left out until it is chosen. */
  lockScreen: Schema.optionalKey(Schema.Boolean),
  /** The computer whose notifications ApplyCalm's own server may pass on to the phone while the app
   * is closed, by its public key. None until the person turns them on. */
  notices: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
export type Choices = typeof Choices.Type;
export const lockScreenOn = (choices: Choices) => choices.lockScreen ?? true;
export type Appearance = Choices["appearance"];

const Written = Schema.fromJsonString(Choices);
const decode = Schema.decodeUnknownOption(Written);

const FIRST: Choices = { language: "system", appearance: "system" };
/** What holds once they are lost. The person may have turned off the lock screen, which names employers. */
const LOST: Choices = { ...FIRST, lockScreen: false };

export interface SettingsView {
  /** Undefined until the phone read them. */
  readonly choices: Choices | undefined;
  /** What was kept could not be read, so the person chooses again, and Settings says so. */
  readonly unread: boolean;
}

export class AppSettings {
  readonly #box: SafeBox;
  readonly #listeners = new Set<() => void>();
  /** The choice made last. The next one waits for it, and so holds it too. */
  #last: Promise<unknown> = Promise.resolve();
  #view: SettingsView = { choices: undefined, unread: false };

  constructor(box: SafeBox) {
    this.#box = box;
  }

  readonly view = (): SettingsView => this.#view;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /**
   * Reads the choices, and gives whether it could. `isOpen` says whether the phone's safe still
   * opens: one that locked meanwhile refuses choices it holds, so they are not lost.
   */
  async start(isOpen: () => boolean = () => true): Promise<boolean> {
    const [read] = await Promise.allSettled([this.#box.read()]);
    if (read.status === "rejected" && !isOpen()) return false;
    if (read.status === "fulfilled" && read.value === null)
      this.#show({ choices: FIRST, unread: false });
    else {
      const kept = decode(read.status === "fulfilled" ? read.value : undefined);
      const choices = Option.getOrElse(kept, () => LOST);
      this.#show({ choices, unread: Option.isNone(kept) });
    }
    return true;
  }

  /** Keeps a choice and then shows it. When the phone cannot keep it, it fails and nothing changed. */
  choose(change: Partial<Choices>): Promise<void> {
    const done = this.#last.then(() => this.#keep(change));
    this.#last = Promise.allSettled([done]);
    return done;
  }

  async #keep(change: Partial<Choices>): Promise<void> {
    const choices = { ...FIRST, ...this.#view.choices, ...change };
    await this.#box.write(JSON.stringify(choices));
    this.#show({ choices, unread: false });
  }

  #show(view: SettingsView): void {
    this.#view = view;
    for (const changed of this.#listeners) changed();
  }
}
