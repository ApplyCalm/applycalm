// One form of My profile that the person has open on the phone. A press is sent once, with the mark of
// what they read, and nothing goes over a change they have not seen. It is held in memory alone.
import { type Named, ProfileChange } from "@applycalm/core/phone-link/profile";
import { Option, Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { draftOf, type FormDraft, isChanged, onto } from "./form-draft.ts";
import {
  baseOf,
  type FormBase,
  type FormOf,
  isKept,
  isNew,
  maybeIt,
  newOf,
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
 * - `sameName`: as `notArrived`, while another new row there has the same name and says other things.
 */
export type FormTold =
  | "changedSince"
  | "notRemoved"
  | "notTaken"
  | "lost"
  | "notArrived"
  | "sameName";
/** How a press ended that closes the form, and the CVs whose own file it kept from employers. */
export interface FormDone {
  readonly how: "saved" | "removed";
  /** A later read can confirm the change, but only the reply names the affected CVs. */
  readonly stopped: readonly Named[] | undefined;
}

export interface FormShown {
  /** Undefined until the computer gave what the form opens with, and once the form is over. */
  readonly draft: FormDraft | undefined;
  /** Whether the connection it came over is gone, so nothing can be pressed. */
  readonly old: boolean;
  /** Why the last look or press brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
  /** Why the form is over. With `gone` what the person typed stays, as nothing else holds it. */
  readonly end: FormDone["how"] | "closed" | "gone" | undefined;
  /** Once it is gone, the form that adds it again, unless the job it needs is gone too. */
  readonly anew: FormOf | undefined;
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
/** What the computer has, null when it is gone, or why it did not say. */
type Missed = "unknown" | "failed" | "updateComputer";
type Got = FormBase | null | Missed;
/** Whether the computer has what a press saves, or for a new row another one of its name. */
type Same = "kept" | "other" | "none";

const readChange = Schema.decodeUnknownOption(ProfileChange);

export class OpenForm {
  #of: FormOf;
  readonly #link: PhoneLink;
  readonly #done: (done: FormDone) => void;
  readonly #listeners = new Set<() => void>();
  #shown: FormShown = {
    draft: undefined,
    old: true,
    trouble: undefined,
    end: undefined,
    anew: undefined,
    sending: undefined,
    told: undefined,
  };
  #open: boolean;
  /** A read under way, and whether another one has to follow it. */
  #reading = false;
  #again = false;
  #pressed: Pressed | undefined;
  /** The form becomes the one of a new row, and takes what stands on the screen once it opens. */
  #turns = false;

  /** `done` hears of a save or a removal that worked, also once the form is off the screen. */
  constructor(of: FormOf, link: PhoneLink, done: (done: FormDone) => void) {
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

  /** Opens the form of a new row with what the person typed for one that is gone. */
  readonly startAnew = (): void => {
    const { draft, anew } = this.#shown;
    if (draft === undefined || anew === undefined) return;
    this.#of = anew;
    this.#turns = true;
    const typed = { ...draft, theirs: {}, clashed: false };
    this.#show({ draft: typed, end: undefined, anew: undefined, told: undefined, old: true });
    this.look();
  };

  /** Saves the form, once its problems are mended. `losing` are the CVs the person was told will stop
   * showing the entry, by the names they read. */
  readonly save = async (losing?: readonly Named[]): Promise<void> => {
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
      ...(losing === undefined ? {} : { losing: losing.map(({ id, name }) => ({ id, name })) }),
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
    if (typeof came === "object")
      this.#finish({ how: press.kind === "save" ? "saved" : "removed", stopped: came.stopped });
    else if (came === "gone") this.#gone(press);
    else if (end.state === "updateComputer")
      this.#show({ sending: undefined, trouble: "updateComputer" });
    else if (end.state === "refused") this.#show({ sending: undefined, told: "notTaken" });
    else {
      this.#pressed = { press, came: came ?? "unknown" };
      if (came === undefined) this.#show({ told: "lost" });
      this.look();
    }
  }

  #finish(done: FormDone): void {
    this.#pressed = undefined;
    this.#show({ draft: undefined, sending: undefined, told: undefined, end: done.how });
    this.#done(done);
  }

  /** What the form is about is not there any more. What was typed is of use unless the person asked to
   * remove it. A new entry whose job is gone can't be added again. */
  #gone(press: Press | undefined): void {
    const draft = press?.kind === "remove" ? undefined : this.#shown.draft;
    const anew = draft && !isNew(this.#of) ? newOf(this.#of, draft.base) : undefined;
    this.#show({ draft, sending: undefined, told: undefined, end: "gone", anew });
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
      const now = await this.#get(this.#of);
      const isThere = typeof now === "object" && now !== null;
      const same = isThere ? await this.#sameAs(pressed?.press, now) : "none";
      if (now === "unknown" || same === "unknown") {
        this.#again = true;
        break;
      }
      if (typeof now === "string" || same === "failed" || same === "updateComputer") {
        // A press whose end only the computer's version tells waits for the next look.
        this.#again = this.#pressed !== undefined;
        const why = typeof now === "string" ? now : same;
        this.#show({ trouble: why === "updateComputer" ? why : "failed" });
        break;
      }
      if (pressed === this.#pressed) this.#pressed = undefined;
      this.#took(now, pressed, same);
    }
    this.#reading = false;
  }

  /** Reads what the form `of` opens with. */
  async #get(of: FormOf): Promise<Got> {
    const [name, input] = readOf(of);
    const end = await this.#link.ask(name, input);
    if (end.state !== "done") return end.state === "refused" ? "failed" : end.state;
    const read = baseOf(of, end.value);
    if (Option.isSome(read)) return read.value;
    this.#link.outdated();
    return "unknown";
  }

  /** Whether `now` has what `press` saves. A new row is only there when one says all of it, so each
   * that has its name and was not there before is read. */
  async #sameAs(press: Press | undefined, now: FormBase): Promise<Same | Missed> {
    if (press?.kind !== "save") return "none";
    if (!isNew(this.#of)) return isKept(this.#of, press.draft, now) ? "kept" : "none";
    const { kind } = this.#of;
    if (kind === "contact" || kind === "preferences" || kind === "work") return "none";
    let other: "other" | "none" = "none";
    for (const id of maybeIt(this.#of, press.draft, now)) {
      const row = await this.#get({ kind, id });
      if (typeof row === "string") return row;
      if (row !== null && isKept(this.#of, press.draft, row)) return "kept";
      if (row !== null) other = "other";
    }
    return other;
  }

  /** Whether the form still asks for anything. */
  #wanted(): boolean {
    return this.#listeners.size > 0 && this.#shown.end === undefined;
  }

  /** The form as it opens on `now`, with what stands on the screen for a row that is gone. */
  #opens(now: FormBase): FormDraft {
    const typed = this.#turns ? this.#shown.draft : undefined;
    this.#turns = false;
    if (typed === undefined) return draftOf(now);
    return { ...draftOf({ ...now, skills: typed.base.skills }), fields: typed.fields };
  }

  /** What a read brought. It tells of `pressed`, whose call was over before the read began. */
  #took(
    now: FormBase | null,
    pressed: Pressed | undefined,
    same: "kept" | "other" | "none" | null,
  ) {
    const read = { old: !this.#open, trouble: undefined };
    if (now === null) {
      if (pressed?.press.kind === "remove") this.#finish({ how: "removed", stopped: undefined });
      else {
        this.#show(read);
        this.#gone(pressed?.press);
      }
      return;
    }
    const draft = this.#turns ? undefined : this.#shown.draft;
    if (draft === undefined || pressed === undefined) {
      this.#show({ ...read, draft: draft ?? this.#opens(now) });
      return;
    }
    const { press, came } = pressed;
    if (came === "unknown" && same === "kept") {
      // No CV shows what the person looks for, or a row that is new.
      const noCv = this.#of.kind === "preferences" || isNew(this.#of);
      this.#finish({ how: "saved", stopped: noCv ? [] : undefined });
      return;
    }
    const mark = press.kind === "save" ? now.mark : now.removal?.mark;
    const before = press.kind === "save" ? press.draft.base.mark : press.mark;
    if (came === "unknown" && mark === before) {
      // The row is as it was. The CVs its questions name may be others by now.
      const base = isNew(this.#of) ? draft.base : now;
      const told = same === "other" ? "sameName" : "notArrived";
      this.#show({ ...read, draft: { ...draft, base }, sending: undefined, told });
    } else {
      const told = press.kind === "save" ? "changedSince" : "notRemoved";
      this.#show({ ...read, draft: onto(draft, now), sending: undefined, told });
    }
  }
}
