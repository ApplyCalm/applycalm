// A file of the person's on its way from the phone to a CV on the computer. It goes in parts, each
// after the computer has the one before, and is held in memory alone.
import { type CvChange, CvFileAnswer, FILE_PART_BYTES } from "@applycalm/core/phone-link/cvs";
import { Option, Schema } from "effect";
import { base64Of } from "../base64.ts";
import type { PhoneLink } from "../link/phone-link.ts";

/** A file the person picked, read whole. */
export interface PickedFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}
/** What came of the phone's own box for picking one: `unread` when the phone could not read it. */
export type Picked = PickedFile | "closed" | "tooBig" | "unread";

/** The file on its way, and how far it is. */
export interface FileSent {
  readonly name: string;
  /**
   * - `waits`: the phone has no connection yet, as after another app held the box for picking.
   * - `goes`: the computer has `share` of it, from 0 to 1.
   * - `last`: the rest is on its way, and the computer then checks the file. Nothing stops it now.
   */
  readonly step: "waits" | "goes" | "last";
  readonly share: number;
}

/** What became of the file. `cut`: the computer never had all of it, so it kept none. */
export type FileCame =
  | CvChange
  | "refused"
  /** The answer to the last part was lost, so only the CV tells. */
  | "unknown"
  | "tooBig"
  | "notCv"
  | "unopened"
  | "stopped"
  | "cut";

const readAnswer = Schema.decodeUnknownOption(CvFileAnswer);

export class CvFile {
  readonly #link: PhoneLink;
  readonly #tells: (sent: FileSent) => void;
  readonly #stopping: Promise<"stopped">;
  #stop: () => void = () => undefined;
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
    if (!this.#last) this.#stop();
  }

  /** Sends `file` for the CV `id` as it had `mark` when the person went to pick one. */
  async send(cv: { readonly id: string; readonly mark: string }, file: PickedFile) {
    this.#tells({ name: file.name, step: "waits", share: 0 });
    const open = await Promise.race([this.#opens(), this.#stopping]);
    if (open !== "open") return open;
    return this.#parts(cv, file);
  }

  async #parts(
    { id, mark }: { readonly id: string; readonly mark: string },
    { name, bytes }: PickedFile,
  ): Promise<FileCame> {
    const size = bytes.length;
    let from = 0;
    while (!this.#last) {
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
