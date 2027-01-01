// A file of the person's on its way from the phone to a CV on the computer. It goes in parts, each
// after the computer has the one before, and is held in memory alone.
import { type CvChange, CvFileAnswer, FILE_PART_BYTES } from "@applycalm/core/phone-link/cvs";
import { Option, Schema } from "effect";
import { base64Of } from "../base64.ts";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

/** A file the person picked, which the phone reads as they come back from its box. */
export interface PickedFile {
  readonly name: string;
  /** All of it, or why the phone has none of it to send. It never fails. */
  readonly reading: Promise<Uint8Array | "tooBig" | "unread">;
}

/** The file on its way, and how far it is. */
export interface FileSent {
  readonly name: string;
  /**
   * - `reads`: the phone reads what the person picked.
   * - `waits`: the phone has no connection yet, as after another app held the box for picking.
   * - `goes`: the computer has `share` of it, from 0 to 1.
   * - `last`: the rest is on its way, and the computer then checks the file.
   * - `looks`: the computer turned it away before that, and the phone reads the CV again.
   */
  readonly step: "reads" | "waits" | "goes" | "last" | "looks";
  readonly share: number;
}

/** Whether the person can still stop it. */
export const canStop = ({ step }: FileSent): boolean => step !== "last" && step !== "looks";

/** What became of the file. `cut`: the computer never had all of it, so it kept none. */
export type FileCame =
  | CvChange
  | "refused"
  /** The answer to the last part was lost, so only the CV tells. */
  | "unknown"
  | "tooBig"
  | "notCv"
  | "unopened"
  | "unread"
  | "stopped"
  | "cut";

interface Ended {
  readonly came: FileCame;
  /** What the CV names the file by if it has it, once the computer had all of it. */
  readonly digest?: string;
}

const readAnswer = Schema.decodeUnknownOption(CvFileAnswer);

/** Which CV gets a file now, and what the file is called. */
interface OnItsWay {
  readonly cv: string;
  readonly name: string;
}

/** The one way to the computer that the files for all CVs share. The computer holds one unfinished
 * file for each connection, so two at once would drop each other. */
export class FileWay {
  readonly #listeners = new Set<() => void>();
  #file: OnItsWay | undefined;

  readonly file = (): OnItsWay | undefined => this.#file;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** Lets `file` go, unless another one is on its way. */
  takes(file: OnItsWay): boolean {
    if (this.#file !== undefined) return false;
    this.#set(file);
    return true;
  }

  leaves(): void {
    this.#set(undefined);
  }

  #set(file: OnItsWay | undefined): void {
    this.#file = file;
    for (const changed of this.#listeners) changed();
  }
}

export class CvFile {
  readonly #link: PhoneLink;
  readonly #tells: (sent: FileSent) => void;
  readonly #stopping: Promise<"stopped">;
  #stop: () => void = () => undefined;
  #stopped = false;
  #last = false;

  constructor(link: PhoneLink, tells: (sent: FileSent) => void) {
    this.#link = link;
    this.#tells = tells;
    this.#stopping = new Promise((resolve) => {
      this.#stop = () => resolve("stopped");
    });
  }

  /** The person stops it. It does nothing once the last part is on its way. */
  stop(): void {
    if (!this.#last) this.end();
  }

  /** Nothing more of it is sent, whatever it waits for now. */
  end(): void {
    this.#stopped = true;
    this.#stop();
  }

  /** Sends `file` for the CV `id` as it had `mark` when the person went to pick one. */
  async send(
    cv: { readonly id: string; readonly mark: string },
    { name, reading }: PickedFile,
  ): Promise<Ended> {
    this.#tells({ name, step: "reads", share: 0 });
    const bytes = await Promise.race([reading, this.#stopping]);
    if (typeof bytes === "string") return { came: bytes };
    this.#tells({ name, step: "waits", share: 0 });
    const open = await Promise.race([this.#opens(), this.#stopping]);
    if (open !== "open") return { came: open };
    const [came, digest] = await Promise.all([
      this.#parts(cv, { name, bytes }),
      this.#link.digest(bytes),
    ]);
    return { came, digest };
  }

  async #parts(
    { id, mark }: { readonly id: string; readonly mark: string },
    { name, bytes }: { readonly name: string; readonly bytes: Uint8Array },
  ): Promise<FileCame> {
    const size = bytes.length;
    let from = 0;
    while (!this.#last) {
      // It can have been stopped since the last answer, and then no part may leave.
      if (this.#stopped) return "stopped";
      const to = Math.min(from + FILE_PART_BYTES, size);
      this.#last = to === size;
      this.#tells({
        name,
        step: this.#last ? "last" : "goes",
        share: size === 0 ? 0 : from / size,
      });
      const part = { id, mark, name, size, from, bytes: base64Of(bytes.subarray(from, to)) };
      const end = await Promise.race([this.#link.ask("addCvOwnFile", part), this.#stopping]);
      if (end === "stopped") return end;
      if (end.state === "unknown") return this.#last ? "unknown" : "cut";
      if (end.state !== "done") return "refused";
      const answer = Option.getOrUndefined(readAnswer(end.value));
      if (answer === undefined) {
        this.#link.outdated();
        return "unknown";
      }
      if (answer !== "more") return answer === "apart" ? "cut" : answer;
      from = to;
    }
    // The computer waits for more than there is, so it has another file than this one.
    return "cut";
  }

  /** Waits until the computer can be asked, for as long as the phone still calls it. */
  #opens(): Promise<"open" | "cut"> {
    return new Promise((resolve) => {
      const look = () => {
        const view = this.#link.view();
        const calling = view.state === "paired" && view.connection === "calling";
        if (calling) return;
        leave();
        resolve(this.#link.isOpen() ? "open" : "cut");
      };
      const leave = this.#link.listen(look);
      look();
    });
  }
}
