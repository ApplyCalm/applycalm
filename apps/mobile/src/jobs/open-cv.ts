// One CV of the person's as they see it on the phone. A press is sent once, with the mark of the CV
// it is about, and what became of it is read from the CV. Everything is held in memory alone.
import { CvChange, CvFileAnswer, PhoneCv } from "@applycalm/core/phone-link/cvs";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { Option, Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { CvFile, type FileCame, type FileSent, type FileWay, type PickedFile } from "./cv-file.ts";
import { type CvDraft, draftOf, isChanged, isSaved, onto, saveOf } from "./cv-draft.ts";

/**
 * What the person has to know about their last press:
 * - `saved`: the computer has the form.
 * - `made`: this is the CV the computer just made from a file of this phone.
 * - `savedMade`: as `saved`, and employers get ApplyCalm's PDF from now on, and not the person's file.
 * - `changedSince`: the CV is another than they read, so nothing changed.
 * - `notRemoved`: as `changedSince`, for a removal, which nothing may repeat unseen.
 * - `notTaken`: the computer refused.
 * - `lost`: the connection ended before the computer said whether it took the press.
 * - `notArrived`: the CV is as before, so it has not taken the press.
 * - `fileAdded`: the CV has the file from this phone, and employers get it.
 * - `fileHeld`: the CV has it, and changed after that, so employers get ApplyCalm's PDF.
 * - `fileChanged`: as `changedSince`, so the CV did not get the file.
 * - `fileNotKept`: the computer's answer was lost, and the CV is as before, so it did not get the file.
 * - The others that begin with `file` say why the CV did not get it, and it is as it was.
 */
export type CvTold =
  | "saved"
  | "made"
  | "savedMade"
  | "changedSince"
  | "notRemoved"
  | "notTaken"
  | "lost"
  | "notArrived"
  | "fileAdded"
  | "fileHeld"
  | "fileChanged"
  | "fileNotKept"
  | "fileTooBig"
  | "fileNotCv"
  | "fileUnopened"
  | "fileUnread"
  | "fileStopped"
  | "fileCut";

export interface CvShown {
  /** Undefined until the computer gave it, since the app started. */
  readonly cv: PhoneCv | undefined;
  /** Whether it is from a connection that is over, so nothing on it can be pressed. */
  readonly old: boolean;
  /** Why the last look brought no CV. */
  readonly trouble: "failed" | "updateComputer" | undefined;
  /** Why there is no such CV any more: the person removed it here, or it went on the computer. */
  readonly end: "removed" | "gone" | undefined;
  readonly sending: Press["kind"] | undefined;
  readonly told: CvTold | undefined;
  /** The file the person gave last, and how far it is while it is being sent. */
  readonly file: FileSent | undefined;
  /** The form the person has open. */
  readonly draft: CvDraft | undefined;
}

interface FilePress {
  readonly kind: "file";
  readonly name: string;
  readonly mark: string;
  /** What the CV names the file by if it has it. Undefined when the phone could not tell. */
  readonly digest: string | undefined;
}

type Press =
  | FilePress
  | { readonly kind: "save"; readonly draft: CvDraft }
  | { readonly kind: "send"; readonly own: boolean; readonly mark: string }
  | { readonly kind: "remove"; readonly mark: string };

interface Pressed {
  readonly press: Press;
  readonly came: CvChange | "refused" | "unknown";
}

const NOTHING: CvShown = {
  cv: undefined,
  old: true,
  trouble: undefined,
  end: undefined,
  sending: undefined,
  told: undefined,
  file: undefined,
  draft: undefined,
};
const readCv = Schema.decodeUnknownOption(PhoneCv);
const readChange = Schema.decodeUnknownOption(CvChange);

/** A press that is one call. A file goes in many (cv-file.ts). */
type Called = Exclude<Press, { readonly kind: "file" }>;
const CALLS = {
  save: "saveCv",
  send: "chooseCvSent",
  remove: "removeCv",
} as const satisfies Record<Called["kind"], CallName>;

/** What to say of a file the CV did not get, where that needs no look at the CV. */
const NOT_GIVEN = {
  tooBig: "fileTooBig",
  notCv: "fileNotCv",
  unopened: "fileUnopened",
  unread: "fileUnread",
  stopped: "fileStopped",
  cut: "fileCut",
} as const satisfies Record<string, CvTold>;
type Came = FileCame<CvFileAnswer>;
const isNotGiven = (came: Came): came is Exclude<Came, Pressed["came"]> =>
  Object.hasOwn(NOT_GIVEN, came);

const markOf = (press: Press): string =>
  press.kind === "save" ? press.draft.base.mark : press.mark;

/** What `press` sends for the CV `id`. */
function inputOf(press: Called, id: string) {
  if (press.kind === "save") return saveOf(press.draft);
  const { mark } = press;
  return press.kind === "send" ? { id, own: press.own, mark } : { id, mark };
}

/** Whether the CV is `now` as `press` leaves it. */
function isDone(press: Press, now: PhoneCv): boolean {
  if (press.kind === "save") return isSaved(press.draft, now);
  return press.kind === "send" && now.file?.goes === press.own;
}

/** What to say of a file the computer took all of, once the CV was read after it. */
function toldOfFile(
  { name, mark, digest }: FilePress,
  came: "done" | "unknown",
  { mark: now, file }: PhoneCv,
): CvTold | undefined {
  // A computer from before the digest names none, and then only the name and the change tell.
  const named = file?.digest !== undefined && digest !== undefined;
  const same = named ? file.digest === digest : came === "done" || (now !== mark && file?.goes);
  const has = file?.name === name && same === true;
  if (has && file.goes) return "fileAdded";
  if (has && now !== mark) return "fileHeld";
  // Another change took it away since, and the CV shows where that stands.
  if (came === "done") return undefined;
  return now === mark ? "fileNotKept" : "fileChanged";
}

/** What to say of a press, once the CV was read after it. */
function toldOf({ press, came }: Pressed, now: PhoneCv): CvTold | undefined {
  if (press.kind === "file" && came !== "refused")
    return came === "done" || came === "unknown" ? toldOfFile(press, came, now) : "fileChanged";
  const done = came === "done" || (came === "unknown" && isDone(press, now));
  // The choice of the file shows where it stands.
  if (done) {
    if (press.kind !== "save") return undefined;
    const swapped = press.draft.base.file?.goes === true && now.file?.goes === false;
    return swapped ? "savedMade" : "saved";
  }
  if (came === "refused") return "notTaken";
  if (came === "unknown" && now.mark === markOf(press)) return "notArrived";
  return press.kind === "remove" ? "notRemoved" : "changedSince";
}

/** What a press came to that the computer's word alone tells, when the CV can't be read after it. */
function endOf({ press, came }: Pressed): Partial<CvShown> | undefined {
  if (came === "refused") return { told: "notTaken" };
  if (came !== "done" || press.kind === "send") return undefined;
  if (press.kind === "file") return { told: "fileAdded" };
  if (press.kind === "save") return { told: "saved", draft: undefined };
  return { ...NOTHING, old: false, end: "removed" };
}

/** The form over the CV as it is `now`, once the person comes back from My profile. A part that both
 * changed asks which of the two stays, as after a refused save. */
function renewed(draft: CvDraft, now: PhoneCv): CvDraft {
  const next = onto(draft, now);
  const both = Object.keys(next.theirs).length > 0;
  return { ...next, clashed: both || (draft.clashed && next.clashed) };
}

export class OpenCv {
  readonly #id: string;
  readonly #link: PhoneLink;
  readonly #way: FileWay;
  readonly #listeners = new Set<() => void>();
  #shown = NOTHING;
  #open: boolean;
  /** A read under way, and whether another one has to follow it. */
  #reading = false;
  #again = false;
  /** The person comes back from My profile, so the form takes what the next read brings, or the one
   * under way, which began after that. */
  #renews: "next" | "now" | undefined;
  /** A press whose outcome the next read tells. */
  #pressed: Pressed | undefined;
  /** The file on its way. */
  #file: CvFile<CvFileAnswer> | undefined;
  /** The computer the CV is on is no longer this phone's. Another one can have a CV of the same number,
   * and hears nothing of what was begun for this one. */
  #over = false;

  constructor(id: string, link: PhoneLink, way: FileWay) {
    this.#id = id;
    this.#link = link;
    this.#way = way;
    this.#open = link.isOpen();
  }

  readonly shown = (): CvShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    if (this.#listeners.size === 1) this.look();
    return () => {
      this.#listeners.delete(changed);
      // What was said about a press is read by now.
      if (this.#listeners.size === 0) this.#show({ old: true, told: undefined });
    };
  };

  /** The connection may have opened or ended. */
  readonly follow = (): void => {
    if (this.#over) return;
    if (this.#link.view().state !== "paired") {
      this.#ends();
      return;
    }
    const before = this.#open;
    this.#open = this.#link.isOpen();
    // A read that ended without an answer is made again here, and not at once.
    if (this.#open && (!before || this.#again)) this.#start();
    // What was said of an earlier press goes too: the screen says one thing at a time.
    if (!this.#open && before)
      this.#show({ old: true, told: this.#shown.told === "lost" ? "lost" : undefined });
  };

  /** Reads the CV again. */
  readonly look = (): void => {
    if (this.#shown.trouble !== undefined) this.#show({ trouble: undefined });
    this.#start();
  };

  /** The person has read what was said about their last press. */
  readonly heard = (): void => this.#show({ told: undefined });

  /** The person saved it from the review of a file, and sees it next. */
  readonly made = (): void => this.#show({ told: "made" });

  /** Opens the form on the CV as it is on show. One with unsaved words goes on, as when the person came
   * here by My profile from that very form. */
  readonly edit = (): void => {
    const { cv, draft } = this.#shown;
    if (draft !== undefined && isChanged(draft)) return;
    if (cv !== undefined) this.#show({ draft: draftOf(cv), told: undefined });
  };

  readonly write = (draft: CvDraft): void => {
    if (this.#shown.draft !== undefined) this.#show({ draft });
  };

  /** Shows the computer's CV in place of what the person changed. They said yes to that. */
  readonly takeTheirs = (): void => {
    const { draft, sending } = this.#shown;
    if (draft !== undefined && sending === undefined)
      this.#show({ draft: draftOf(draft.base), told: undefined });
  };

  /** Takes what the person just changed in My profile into the form, and keeps what they typed in it. */
  readonly renew = (): void => {
    this.#renews = "next";
    this.look();
  };

  /** Closes the form without a save. */
  readonly drop = (): void => {
    this.#renews = undefined;
    if (this.#shown.draft !== undefined) this.#show({ draft: undefined });
  };

  readonly save = async (): Promise<void> => {
    const { draft } = this.#shown;
    if (draft === undefined) return;
    if (isChanged(draft)) await this.#press({ kind: "save", draft });
    else this.drop();
  };

  /** Chooses the person's own file, or ApplyCalm's PDF, for employers. */
  readonly send = async (own: boolean): Promise<void> => {
    const { cv } = this.#shown;
    if (cv !== undefined) await this.#press({ kind: "send", own, mark: cv.mark });
  };

  readonly remove = async (): Promise<void> => {
    const { cv, draft } = this.#shown;
    const mark = (draft?.base ?? cv)?.mark;
    if (mark !== undefined) await this.#press({ kind: "remove", mark });
  };

  /**
   * Gives the CV the file the person picked, as they saw the CV when they went to pick it, with
   * `mark`. The connection can have ended meanwhile, as Android puts the app away for its box.
   */
  readonly give = async (picked: PickedFile | "unread", mark: string): Promise<void> => {
    const { sending, end } = this.#shown;
    if (this.#over || sending !== undefined || end !== undefined) return;
    if (picked === "unread") {
      this.#show({ told: "fileUnread" });
      return;
    }
    const { name } = picked;
    if (!this.#way.takes({ cv: this.#id, name })) return;
    this.#show({ sending: "file", told: undefined });
    const file = new CvFile(this.#link, (sent) => this.#show({ file: sent }), {
      call: "addCvOwnFile",
      about: { id: this.#id, mark },
      answer: CvFileAnswer,
    });
    this.#file = file;
    try {
      const { came, digest } = await file.send(picked);
      this.#fileCame({ kind: "file", name, mark, digest }, came);
    } catch (error) {
      // Its words can name the file, which stays out of the phone's log.
      console.error(`A CV file was not sent (${error instanceof Error ? error.name : "unknown"}).`);
      file.end();
      // The CV tells whether the computer has it after all.
      this.#fileCame({ kind: "file", name, mark, digest: undefined }, "unknown");
    } finally {
      this.#file = undefined;
      this.#way.leaves();
    }
  };

  #fileCame(press: FilePress, came: Came): void {
    if (this.#over) return;
    if (isNotGiven(came)) {
      this.#show({ sending: undefined, told: NOT_GIVEN[came] });
      return;
    }
    const { file } = this.#shown;
    if (file !== undefined && file.step !== "last")
      this.#show({ file: { ...file, step: "looks" } });
    this.#came({ press, came });
  }

  readonly stopFile = (): void => this.#file?.stop();

  /** Sends what the person pressed, unless another press is under way or the CV is old. */
  async #press(press: Called): Promise<void> {
    const { sending, old, end: over } = this.#shown;
    if (old || sending !== undefined || over !== undefined) return;
    this.#show({ sending: press.kind, told: undefined });
    const end = await this.#link.ask(CALLS[press.kind], inputOf(press, this.#id));
    const came = end.state === "done" ? Option.getOrUndefined(readChange(end.value)) : "refused";
    if (came === undefined) this.#link.outdated();
    this.#came({ press, came: end.state === "unknown" ? "unknown" : (came ?? "unknown") });
  }

  /** Reads the CV, which tells what became of a press. */
  #came(pressed: Pressed): void {
    this.#pressed = pressed;
    if (pressed.came === "unknown") this.#show({ told: "lost" });
    this.look();
  }

  #ends(): void {
    this.#over = true;
    this.#open = false;
    this.#file?.end();
    this.#show({ old: true, sending: undefined, told: undefined });
  }

  #start(): void {
    this.#again = true;
    if (!this.#reading) void this.#read();
  }

  #show(change: Partial<CvShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#again && this.#open && this.#wanted()) {
      this.#again = false;
      const pressed = this.#pressed;
      if (this.#renews === "next") this.#renews = "now";
      const end = await this.#link.ask("cvToEdit", this.#id);
      if (end.state === "unknown") {
        this.#again = true;
        break;
      }
      const read = end.state === "done" ? readCv(end.value) : Option.none();
      if (end.state === "done" && Option.isNone(read)) {
        this.#again = true;
        this.#link.outdated();
        break;
      }
      if (Option.isNone(read)) {
        this.#missed(end.state === "updateComputer" ? "updateComputer" : "failed");
        break;
      }
      if (pressed === this.#pressed) this.#pressed = undefined;
      this.#took(read.value, pressed);
    }
    this.#reading = false;
  }

  /** Whether anyone sees the CV, or a press still waits to be told of. */
  #wanted(): boolean {
    return this.#listeners.size > 0 || this.#pressed !== undefined;
  }

  /** The CV is not there any more. What the person typed stays, as nothing else holds it, unless they
   * asked to remove the CV. */
  #gone(press: Press | undefined): void {
    const { draft } = this.#shown;
    const keeps = press?.kind !== "remove" && draft !== undefined && isChanged(draft);
    const typed = keeps ? draft : undefined;
    this.#show({ ...NOTHING, old: false, end: "gone", draft: typed });
  }

  /** What a read brought. It tells of `pressed`, whose call was over before the read began. */
  #took(cv: PhoneCv | null, pressed: Pressed | undefined): void {
    const over = pressed === undefined ? {} : { sending: undefined };
    if (cv === null) {
      const { press, came } = pressed ?? {};
      const removed = press?.kind === "remove" && (came === "done" || came === "unknown");
      if (removed) this.#show({ ...NOTHING, old: false, end: "removed" });
      else this.#gone(press);
      return;
    }
    const told = pressed === undefined ? this.#shown.told : toldOf(pressed, cv);
    const { draft } = this.#shown;
    const renews = this.#renews === "now" && pressed === undefined;
    if (this.#renews === "now") this.#renews = undefined;
    this.#show({
      cv,
      old: !this.#open,
      trouble: undefined,
      end: undefined,
      told,
      ...over,
      ...(renews && draft !== undefined ? { draft: renewed(draft, cv) } : {}),
      ...(pressed !== undefined && (told === "saved" || told === "savedMade")
        ? { draft: undefined }
        : {}),
      ...(pressed !== undefined && (told === "changedSince" || told === "notRemoved") && draft
        ? { draft: onto(draft, cv) }
        : {}),
    });
  }

  /** The computer gave no CV. A press whose end only the CV tells waits for the next read, which the
   * computer's own word brings on every few seconds, or the person's Try again. */
  #missed(trouble: "failed" | "updateComputer"): void {
    const pressed = this.#pressed;
    if (pressed?.came === "gone") {
      this.#pressed = undefined;
      this.#gone(pressed.press);
      this.#show({ trouble });
      return;
    }
    const ended = pressed && endOf(pressed);
    if (ended === undefined) {
      this.#again = pressed !== undefined;
      this.#show({ trouble });
      return;
    }
    this.#pressed = undefined;
    this.#show({ trouble, sending: undefined, ...ended });
  }
}
