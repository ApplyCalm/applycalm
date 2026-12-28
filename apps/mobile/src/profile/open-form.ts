// One form of My profile that the person has open on the phone. A press is sent once, with the mark of
// what they read, and nothing goes over a change they have not seen. It is held in memory alone.
import { ProfileChange } from "@applycalm/core/phone-link/profile";
import { Option, Schema } from "effect";
import type { PhoneLink } from "../link/phone-link.ts";
import { draftOf, type FormDraft, isChanged, onto } from "./form-draft.ts";
import {
  baseOf,
  type FormBase,
  type FormOf,
  isKept,
  readForm,
  readOf,
  saveCallOf,
} from "./forms.ts";

/**
 * What the person has to know about their last press:
 * - `changedSince`: the computer has another version than they read, so nothing was saved.
 * - `notRemoved`: as `changedSince`, for a removal, which nothing may repeat unseen.
 * - `notTaken`: the computer refused.
 * - `lost`: the connection ended before the computer said whether it took the press.
 * - `notArrived`: all is as before, so the computer has not taken the press.
 */
export type FormTold = "changedSince" | "notRemoved" | "notTaken" | "lost" | "notArrived";
/** How a press ended that closes the form. */
export type FormDone = "saved" | "removed";

export interface FormShown {
  /** Undefined until the computer gave what the form opens with, and once the form is over. */
  readonly draft: FormDraft | undefined;
  /** Whether the connection it came over is gone, so nothing can be pressed. */
  readonly old: boolean;
  /** Why the last look brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
  /** Why the form is over. With `gone` what the person typed stays, as nothing else holds it. */
  readonly end: FormDone | "closed" | "gone" | undefined;
  readonly sending: "save" | "remove" | undefined;
  readonly told: FormTold | undefined;
}

type Press = { readonly draft: FormDraft } & (
  | { readonly kind: "save"; readonly input: Schema.Json }
  | { readonly kind: "remove"; readonly input: Schema.Json; readonly mark: string }
);
/** A press whose end the computer's version tells: it was refused for a newer one, or nobody knows. */
interface Pressed {
  readonly press: Press;
  readonly came: "changedSince" | "unknown";
}

const readChange = Schema.decodeUnknownOption(ProfileChange);

export class OpenForm {
  readonly #of: FormOf;
  readonly #link: PhoneLink;
  readonly #done: (how: FormDone) => void;
  readonly #listeners = new Set<() => void>();
  #shown: FormShown = {
    draft: undefined,
    old: true,
    trouble: undefined,
    end: undefined,
    sending: undefined,
    told: undefined,
  };
  #open: boolean;
  /** A read under way, and whether another one has to follow it. */
  #reading = false;
  #again = false;
  #pressed: Pressed | undefined;

  /** `done` hears of a save or a removal that worked, also once the form is off the screen. */
  constructor(of: FormOf, link: PhoneLink, done: (how: FormDone) => void) {
    this.#of = of;
    this.#link = link;
    this.#done = done;
    this.#open = link.isOpen();
  }

  readonly shown = (): FormShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    if (this.#listeners.size === 1) this.look();
    return () => this.#listeners.delete(changed);
  };

  /** The connection may have opened or ended. */
  readonly follow = (): void => {
    const before = this.#open;
    this.#open = this.#link.isOpen();
    if (this.#open && (!before || this.#again)) this.#start();
    if (!this.#open && before)
      this.#show({ old: true, told: this.#shown.told === "lost" ? "lost" : undefined });
  };

  /** Reads what the computer has again. */
  readonly look = (): void => {
    if (this.#shown.trouble !== undefined) this.#show({ trouble: undefined });
    this.#start();
  };

  /** The person has read what was said about their last press. */
  readonly heard = (): void => this.#show({ told: undefined });

  readonly write = (draft: FormDraft): void => {
    if (this.#shown.draft !== undefined) this.#show({ draft });
  };

  /** Shows what the computer has in place of what the person changed. They said yes to that. */
  readonly takeTheirs = (): void => {
    const { draft, sending } = this.#shown;
    if (draft !== undefined && sending === undefined)
      this.#show({ draft: draftOf(draft.base), told: undefined });
  };

  /** Closes the form without a save. */
  readonly drop = (): void => this.#show({ draft: undefined, end: "closed" });

  /** Saves the form, once its problems are mended. `losing` are the CVs the person was told will stop
   * showing the entry. */
  readonly save = async (losing?: readonly string[]): Promise<void> => {
    const { draft } = this.#shown;
    if (draft === undefined) return;
    const { base, fields } = draft;
    if (base.mark !== undefined && !isChanged(draft)) {
      this.drop();
      return;
    }
    const read = readForm(this.#of, base, fields);
    if ("problems" in read) return;
    const input = {
      ...read.input,
      ...(losing === undefined ? {} : { losing }),
      ...(base.mark === undefined ? {} : { mark: base.mark }),
    };
    await this.#press({ kind: "save", draft, input });
  };

  /** Removes the row, with what the question named. */
  readonly remove = async (): Promise<void> => {
    const { draft } = this.#shown;
    const mark = draft?.base.removal?.mark;
    if (draft === undefined || mark === undefined || !("id" in this.#of)) return;
    await this.#press({ kind: "remove", draft, mark, input: { id: this.#of.id, mark } });
  };

  async #press(press: Press): Promise<void> {
    const { sending, old, end: over } = this.#shown;
    if (old || sending !== undefined || over !== undefined) return;
    this.#show({ sending: press.kind, told: undefined });
    const call = press.kind === "save" ? saveCallOf(this.#of) : "removeFromProfile";
    const end = await this.#link.ask(call, press.input);
    const came = end.state === "done" ? Option.getOrUndefined(readChange(end.value)) : undefined;
    if (end.state === "done" && came === undefined) this.#link.outdated();
    if (came === "done") this.#finish(press.kind === "save" ? "saved" : "removed");
    else if (came === "gone") this.#show({ sending: undefined, end: "gone" });
    else if (end.state === "refused" || end.state === "updateComputer")
      this.#show({ sending: undefined, told: "notTaken" });
    else {
      this.#pressed = { press, came: came ?? "unknown" };
      if (came === undefined) this.#show({ told: "lost" });
      this.look();
    }
  }

  #finish(how: FormDone): void {
    this.#pressed = undefined;
    this.#show({ draft: undefined, sending: undefined, told: undefined, end: how });
    this.#done(how);
  }

  #start(): void {
    this.#again = true;
    if (!this.#reading) void this.#read();
  }

  #show(change: Partial<FormShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#again && this.#open && this.#wanted()) {
      this.#again = false;
      const pressed = this.#pressed;
      const [name, input] = readOf(this.#of);
      const end = await this.#link.ask(name, input);
      if (end.state === "unknown") {
        this.#again = true;
        break;
      }
      const read = end.state === "done" ? baseOf(this.#of, end.value) : Option.none();
      if (end.state === "done" && Option.isNone(read)) {
        this.#again = true;
        this.#link.outdated();
        break;
      }
      if (Option.isNone(read)) {
        // A press whose end only the computer's version tells waits for the next look.
        this.#again = this.#pressed !== undefined;
        this.#show({ trouble: end.state === "updateComputer" ? "updateComputer" : "failed" });
        break;
      }
      if (pressed === this.#pressed) this.#pressed = undefined;
      this.#took(read.value, pressed);
    }
    this.#reading = false;
  }

  /** Whether the form still asks for anything. */
  #wanted(): boolean {
    return this.#listeners.size > 0 && this.#shown.end === undefined;
  }

  /** What a read brought. It tells of `pressed`, whose call was over before the read began. */
  #took(now: FormBase | null, pressed: Pressed | undefined): void {
    const read = { old: !this.#open, trouble: undefined };
    if (now === null) {
      if (pressed?.press.kind === "remove") this.#finish("removed");
      else this.#show({ ...read, sending: undefined, told: undefined, end: "gone" });
      return;
    }
    const { draft = draftOf(now) } = this.#shown;
    if (pressed === undefined) {
      this.#show({ ...read, draft });
      return;
    }
    const { press, came } = pressed;
    if (came === "unknown" && press.kind === "save" && isKept(this.#of, press.draft, now)) {
      this.#finish("saved");
      return;
    }
    const mark = press.kind === "save" ? now.mark : now.removal?.mark;
    const before = press.kind === "save" ? press.draft.base.mark : press.mark;
    if (came === "unknown" && mark === before)
      this.#show({ ...read, draft, sending: undefined, told: "notArrived" });
    else {
      const told = press.kind === "save" ? "changedSince" : "notRemoved";
      this.#show({ ...read, draft: onto(draft, now), sending: undefined, told });
    }
  }
}
