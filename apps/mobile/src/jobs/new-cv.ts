// The new CV that the computer makes from a file of this phone, as the person sees it here
// (ARCHITECTURE §8). The computer has one import, which is read again each time it says that something
// of it changed. A press goes once, and where its answer was lost the import tells what became of it.
import {
  CvImportPressed,
  CvImportSaved,
  type CvReader,
  type ImportNow,
  NewCvAnswer,
  PhoneCvImport,
} from "@applycalm/core/phone-link/cv-import";
import type { CallName } from "@applycalm/core/phone-link/messages";
import type { CallEnd } from "@applycalm/core/phone-side/calls";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { Option, Schema } from "effect";
import { CvFile, type FileCame, type FileSent, type FileWay, type PickedFile } from "./cv-file.ts";
import { changed, draftOf, isChanged, type NewCvDraft, onto, readDraft } from "./new-cv-draft.ts";

/**
 * What the person has to know about their last press:
 * - `lost`: the connection ended before the computer said whether it took the press. Nobody knows yet.
 * - `notArrived`: the import is as before, so the computer has not taken the press.
 * - `notTaken`: the computer refused.
 * - `changedSince`: the import is another than they read, so the press did nothing.
 * - `agentChanged`: the file would go to another AI than they read, so nothing was sent.
 * - `runStopped`: they stopped the AI, which kept nothing.
 * - `fileNotKept`: the computer has no such file, and nobody can say why.
 * - The others that begin with `file` say why the computer did not take it.
 */
export type NewCvTold =
  | "lost"
  | "notArrived"
  | "notTaken"
  | "changedSince"
  | "agentChanged"
  | "runStopped"
  | "fileNotKept"
  | "fileBusy"
  | "fileTooBig"
  | "fileNotCv"
  | "fileUnopened"
  | "filePictures"
  | "fileUnread"
  | "fileStopped"
  | "fileCut";

/** How the import the person had here ended: saved, with the CV, or gone with nothing more of it
 * saved. Neither is known before the computer says so. */
export interface NewCvEnd {
  readonly how: "saved" | "gone";
  readonly cv: string | null;
  /** This phone saved it. */
  readonly here: boolean;
  /** The person had changed something here that is not in it. */
  readonly changed: boolean;
}

export interface NewCvShown {
  /** Undefined until the computer gave it, since the app started. */
  readonly now: ImportNow | undefined;
  /** It is from a connection that is over, so nothing on it can be pressed. */
  readonly old: boolean;
  /** Why the last read brought nothing. */
  readonly trouble: "failed" | "updateComputer" | undefined;
  /** The file on its way. */
  readonly file: FileSent | undefined;
  /** The press under way. Every other one waits for it. */
  readonly sending: Press["kind"] | "file" | undefined;
  readonly told: NewCvTold | undefined;
  /** The review with what the person changed in it here. */
  readonly draft: NewCvDraft | undefined;
  readonly end: NewCvEnd | undefined;
}

type Press =
  | { readonly kind: "read"; readonly import: string; readonly to: CvReader }
  | { readonly kind: "stop" | "drop" | "save"; readonly import: string };

/** What the next read of the import has to tell of. */
type Pressed =
  | { readonly press: Press }
  /** All of the file went, and its answer was lost. */
  | { readonly file: string; readonly digest: string | undefined };

const NOTHING: NewCvShown = {
  now: undefined,
  old: true,
  trouble: undefined,
  file: undefined,
  sending: undefined,
  told: undefined,
  draft: undefined,
  end: undefined,
};

/** The name the way for files knows this one by. A CV has a number. */
const NEW_CV = "new";

const readImport = Schema.decodeUnknownOption(PhoneCvImport);
const readPressed = Schema.decodeUnknownOption(CvImportPressed);
const readSaved = Schema.decodeUnknownOption(CvImportSaved);
const CALLS = {
  read: "readCvImport",
  stop: "stopCvImport",
  drop: "dropCvImport",
  save: "saveCvImport",
} as const satisfies Record<Press["kind"], CallName>;

/** What to say of a file the computer did not take. */
const NOT_TAKEN: Readonly<Record<Exclude<FileCame<NewCvAnswer>, "here" | "unknown">, NewCvTold>> = {
  busy: "fileBusy",
  tooBig: "fileTooBig",
  notCv: "fileNotCv",
  unopened: "fileUnopened",
  pictures: "filePictures",
  unread: "fileUnread",
  stopped: "fileStopped",
  cut: "fileCut",
  refused: "notTaken",
};

const isDrop = (pressed: Pressed): boolean => "press" in pressed && pressed.press.kind === "drop";

/** Whether `now` goes on with the file of `before`, as a run names its import anew. */
const goesOn = (before: ImportNow | undefined, now: ImportNow): boolean =>
  before !== undefined &&
  "file" in before &&
  "file" in now &&
  before.file.digest === now.file.digest;

const keyOf = (now: ImportNow | undefined): string | undefined =>
  now !== undefined && "import" in now ? now.import : undefined;

export class NewCv {
  readonly #link: PhoneLink;
  readonly #way: FileWay;
  readonly #listeners = new Set<() => void>();
  #shown = NOTHING;
  #reading = false;
  #stale = true;
  /** The connection ended since the last read began. */
  #cut = false;
  #pressed: Pressed | undefined;
  /** A press waits for its answer. */
  #asking = false;
  /** How many presses and files were answered. */
  #answered = 0;
  /** The import the person had removed here, or sent another file for. Its end is no news. */
  #dropped: string | undefined;
  #file: CvFile<NewCvAnswer> | undefined;
  /** What the computer said last of the import with what waits. */
  #said = "";

  constructor(link: PhoneLink, way: FileWay) {
    this.#link = link;
    this.#way = way;
    link.listen(() => this.#follow());
    link.onMessage((message) => {
      if (message.type !== "needsYou") return;
      const said = JSON.stringify(message.cvImport ?? null);
      if (said !== this.#said) this.look();
      this.#said = said;
    });
  }

  readonly shown = (): NewCvShown => this.#shown;

  readonly listen = (heard: () => void): (() => void) => {
    this.#listeners.add(heard);
    if (this.#listeners.size === 1) this.look();
    return () => {
      this.#listeners.delete(heard);
      // What was said about a press is read by now. What the person changed stays.
      if (this.#listeners.size === 0) this.#show({ old: true, told: this.#stillLost() });
    };
  };

  /** Reads the import again. */
  readonly look = (): void => {
    this.#stale = true;
    if (!this.#reading) void this.#read();
  };

  /** The person asks for it again after it did not come. */
  readonly again = (): void => {
    this.#show({ trouble: undefined });
    this.look();
  };

  /** The person has read what was said about their last press. */
  readonly heard = (): void => this.#show({ told: this.#stillLost() });

  /** The person has read how the import before ended, and goes on. */
  readonly begin = (): void => this.#show({ end: undefined, told: undefined, draft: undefined });

  readonly write = (name: string, value: string): void => {
    const { draft, sending } = this.#shown;
    if (draft !== undefined && sending === undefined && draft.base.saving !== true)
      this.#show({ draft: changed(draft, name, value) });
  };

  /** Shows what the computer has in place of what the person changed. They said yes to that. */
  readonly takeTheirs = (): void => {
    const { draft, sending } = this.#shown;
    if (draft !== undefined && sending === undefined)
      this.#show({ draft: draftOf(draft.base), told: this.#stillLost() });
  };

  /** Sends the file the person picked. */
  readonly give = async (picked: PickedFile | "unread"): Promise<void> => {
    if (this.#shown.sending !== undefined) return;
    if (picked === "unread") {
      this.#show({ told: "fileUnread", end: undefined });
      return;
    }
    const { name } = picked;
    if (!this.#way.takes({ cv: NEW_CV, name })) return;
    this.#dropped = keyOf(this.#shown.now);
    this.#show({ sending: "file", told: undefined, end: undefined, draft: undefined });
    const file = new CvFile(this.#link, (sent) => this.#show({ file: sent }), {
      call: "addNewCvFile",
      about: {},
      answer: NewCvAnswer,
    });
    this.#file = file;
    try {
      const { came, digest } = await file.send(picked);
      this.#fileCame(name, came, digest);
    } catch (error) {
      // Its words can name the file, which stays out of the phone's log.
      console.error(`A CV file was not sent (${error instanceof Error ? error.name : "unknown"}).`);
      file.end();
      this.#fileCame(name, "unknown", undefined);
    } finally {
      this.#file = undefined;
      this.#way.leaves();
    }
  };

  readonly stopFile = (): void => this.#file?.stop();

  /** Has the AI on show read the file. */
  readonly read = async (): Promise<void> => {
    const { now } = this.#shown;
    if (now?.kind !== "file" || now.agent === null) return;
    const to = { ...now.agent };
    await this.#press({ kind: "read", import: now.import, to }, { import: now.import, to });
  };

  readonly stop = (): Promise<void> => this.#pressNow("stop");
  readonly drop = (): Promise<void> => this.#pressNow("drop");

  /** Saves the review as it stands on the screen, once nothing keeps it from that. */
  readonly save = async (): Promise<void> => {
    const { draft } = this.#shown;
    if (draft === undefined) return;
    const read = readDraft(draft);
    if ("problems" in read) return;
    const { import: of, mark } = draft.base;
    const kept = JSON.parse(JSON.stringify(read.input));
    await this.#press({ kind: "save", import: of }, { import: of, mark, kept });
  };

  async #pressNow(kind: "stop" | "drop"): Promise<void> {
    const of = keyOf(this.#shown.now);
    if (of !== undefined) await this.#press({ kind, import: of }, { import: of });
  }

  /** Sends `press` once, unless another one is under way or nobody knows yet what became of the last. */
  async #press(press: Press, input: Schema.Json): Promise<void> {
    const { sending, old, told } = this.#shown;
    if (old || sending !== undefined || told === "lost") return;
    this.#show({ sending: press.kind, told: undefined });
    this.#asking = true;
    const end = await this.#link.ask(CALLS[press.kind], input);
    this.#asking = false;
    this.#answered += 1;
    if (end.state === "unknown") {
      this.#pressed = { press };
      this.#show({ sending: undefined, told: "lost" });
    } else this.#cameOf(press, end);
    this.look();
  }

  /** What the computer said of `press`. The next read shows where the import then stands. */
  #cameOf({ kind, import: of }: Press, end: Exclude<CallEnd, { readonly state: "unknown" }>): void {
    if (end.state === "updateComputer") {
      this.#show({ sending: undefined, trouble: "updateComputer" });
      return;
    }
    if (end.state === "refused") {
      this.#show({ sending: undefined, told: "notTaken" });
      return;
    }
    const came =
      kind === "save"
        ? Option.getOrUndefined(readSaved(end.value))
        : Option.getOrUndefined(readPressed(end.value));
    if (came === undefined) this.#link.outdated();
    else if (typeof came === "object")
      this.#ends({ how: "saved", cv: came.saved, here: true, changed: false });
    // The press goes on until the next read, as what is on the screen is no longer so.
    else if (came !== "done") this.#show({ told: came });
    else {
      if (kind === "drop") this.#dropped = of;
      if (kind === "stop") this.#show({ told: "runStopped" });
    }
  }

  #ends(how: NewCvEnd): void {
    const end = this.#endOf(how);
    this.#show({ now: undefined, draft: undefined, sending: undefined, told: undefined, end });
  }

  /** What to say of an end. Once the person left their own Save, the CV is in the list, and the next new
   * one begins anew. */
  #endOf(end: NewCvEnd): NewCvEnd | undefined {
    const isTheirs = end.how === "saved" && end.here;
    return isTheirs && this.#listeners.size === 0 ? undefined : end;
  }

  #fileCame(name: string, came: FileCame<NewCvAnswer>, digest: string | undefined): void {
    const { file } = this.#shown;
    // Another computer can be the phone's by now, and hears nothing of a file for this one.
    if (this.#link.view().state !== "paired") return;
    this.#answered += 1;
    if (came !== "here" && came !== "unknown") {
      // The file before it stays, and its end is news again.
      this.#dropped = undefined;
      this.#show({ sending: undefined, told: NOT_TAKEN[came] });
      this.look();
      return;
    }
    if (came === "unknown") this.#pressed = { file: name, digest };
    else if (file !== undefined) this.#show({ file: { ...file, step: "looks" } });
    this.look();
  }

  #follow(): void {
    if (this.#link.view().state !== "paired") {
      this.#file?.end();
      this.#pressed = undefined;
      this.#dropped = undefined;
      this.#said = "";
      if (this.#shown !== NOTHING) this.#show(NOTHING);
      return;
    }
    if (this.#link.isOpen()) {
      if (this.#shown.old) this.look();
      return;
    }
    this.#cut = true;
    if (!this.#shown.old) this.#show({ old: true, told: this.#stillLost() });
  }

  #stillLost(): "lost" | undefined {
    return this.#shown.told === "lost" ? "lost" : undefined;
  }

  /** Whether anyone sees the import, or a press still waits to be told of. */
  #wanted(): boolean {
    const { sending } = this.#shown;
    return this.#listeners.size > 0 || this.#pressed !== undefined || sending !== undefined;
  }

  async #read(): Promise<void> {
    this.#reading = true;
    while (this.#stale && this.#link.isOpen() && this.#wanted()) {
      this.#stale = false;
      // A read from before the press never tells of it.
      const pressed = this.#pressed;
      this.#cut = false;
      const answered = this.#answered;
      const end = await this.#link.ask("getCvImport");
      // It can be from before a press, whose answer has the import read again.
      if (this.#asking || answered !== this.#answered) continue;
      if (end.state === "unknown") this.#stale = true;
      // The next connection reads it anew. On one that goes on, the person has to hear of it.
      if (end.state === "unknown" && (this.#cut || !this.#link.isOpen())) continue;
      const came = end.state === "done" ? Option.getOrUndefined(readImport(end.value)) : undefined;
      if (end.state === "done" && came === undefined) {
        this.#link.outdated();
        break;
      }
      if (came === undefined) {
        const why = end.state === "updateComputer" ? "updateComputer" : "failed";
        this.#show({ trouble: why, ...(this.#file === undefined && { sending: undefined }) });
        break;
      }
      if (pressed === this.#pressed) this.#pressed = undefined;
      this.#took(came, pressed);
    }
    this.#reading = false;
  }

  /** What a read brought. It tells of `pressed`, whose call was over before the read began. */
  #took({ now, saved }: PhoneCvImport, pressed: Pressed | undefined): void {
    const { now: before, draft, end, told } = this.#shown;
    const had = keyOf(before);
    const isThere = had !== undefined && keyOf(now) === had;
    const review = now.kind === "review" ? now : undefined;
    const mine = draft !== undefined && isChanged(draft);
    const shown: Partial<NewCvShown> = {
      now,
      old: !this.#link.isOpen(),
      trouble: undefined,
      draft: review && (isThere && draft !== undefined ? onto(draft, review) : draftOf(review)),
      // A file on its way stays on the screen, whatever the computer has until then.
      ...(this.#file === undefined ? { sending: undefined } : {}),
    };
    if (had !== undefined && saved?.import === had) {
      const { cv, here } = saved;
      const how = { how: "saved", cv, here, changed: mine && !here } as const;
      this.#show({ ...shown, told: undefined, end: this.#endOf(how) });
      return;
    }
    if (pressed !== undefined && "file" in pressed && isThere) this.#dropped = undefined;
    const isAsked = had === this.#dropped || (pressed !== undefined && isDrop(pressed));
    // A file that did not open was never there. Its answer says why, where this phone hears it.
    const wasOpening = before?.kind === "file" && before.opening === true;
    // One that became the computer's own goes on there, which the page says.
    const isOver = had !== undefined && !isThere && now.kind !== "other";
    if (isOver && !isAsked && !wasOpening && !goesOn(before, now)) {
      const gone = { how: "gone", cv: null, here: false, changed: mine } as const;
      this.#show({ ...shown, told: undefined, end: gone });
      return;
    }
    // Someone else had the file read again, or removed what was found in it.
    const isOther = before?.kind === "review" && !(review !== undefined && isThere) && !isAsked;
    const isUnheard = wasOpening && this.#file === undefined && !goesOn(before, now);
    const unopened = isUnheard ? (told ?? "fileNotKept") : undefined;
    const news = this.#toldOf(pressed, now) ?? (isOther ? "changedSince" : unopened);
    const isNews = pressed !== undefined || isOther || isUnheard;
    this.#show({
      ...shown,
      told: isNews ? news : told,
      // A new import takes the place of what was said of the one before.
      end: now.kind === "none" ? end : undefined,
    });
  }

  /** What to say of a press whose answer was lost, by where the import stands after it. */
  #toldOf(pressed: Pressed | undefined, now: ImportNow): NewCvTold | undefined {
    if (pressed === undefined) return undefined;
    if ("file" in pressed) {
      const { digest, file } = pressed;
      if (!("file" in now)) return "fileNotKept";
      // A phone that could not tell what its file is named by goes by the name.
      const has = digest === undefined ? now.file.name === file : now.file.digest === digest;
      return has ? undefined : "fileNotKept";
    }
    const { kind, import: of } = pressed.press;
    if (keyOf(now) !== of) return undefined;
    if (kind === "save" && now.kind === "review" && now.saving === true) {
      // Whether that is this phone's own press shows once it is over.
      this.#pressed = pressed;
      return "lost";
    }
    return kind === "stop" && now.kind === "file" ? "runStopped" : "notArrived";
  }

  #show(change: Partial<NewCvShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const heard of this.#listeners) heard();
  }
}
