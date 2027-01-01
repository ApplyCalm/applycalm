// What the phone takes of a file the person picked: its bytes, up to the most a CV may have, and a
// name the computer takes.
import { CV_FILE_BYTES_MAX, FILE_NAME_MAX } from "@applycalm/core/phone-link/cvs";
import { unitsOf } from "@applycalm/core/phone-side/live/typed";
import type { PickedFile } from "./cv-file.ts";

/** A file as the phone's own code gives it (native/pick-file.ts). */
interface OnPhone {
  /** How long the phone says it is. Android can say nothing, or too little. */
  readonly size: number | undefined;
  /** Makes the copy that `open` opens, where the phone made none for the app. */
  readonly copy?: () => Promise<void>;
  readonly open: () => {
    /** It can give fewer than `length`, and gives none at the end. */
    readonly readBytes: (length: number) => Promise<Uint8Array>;
    readonly close: () => void;
  };
  /** Deletes the app's copy, or what there is of it. */
  readonly drop: () => void;
}

/** Runs `tidies`, whose failure takes nothing from what was read. The error can name the file, so the
 * phone's log gets only `what`. */
function tidily(what: string, tidies: () => void): void {
  try {
    tidies();
  } catch {
    console.error(what);
  }
}

export const COPY_PREFIX = "picked-";
const COPY_LEFT = "The copy of a picked file was not deleted.";

/** Android can close the app before the read finishes and deletes its copy. */
export function clearPicked(files: () => readonly { name: string; delete(): void }[]): void {
  tidily("The cache could not be read.", () => {
    for (const file of files())
      if (file.name.startsWith(COPY_PREFIX)) tidily(COPY_LEFT, () => file.delete());
  });
}

/** Reads `file` until its end, or until it is longer than a CV may be. */
async function readUpTo(file: ReturnType<OnPhone["open"]>): Promise<Uint8Array | "tooBig"> {
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (length <= CV_FILE_BYTES_MAX) {
      const part = await file.readBytes(CV_FILE_BYTES_MAX + 1 - length);
      if (part.length === 0) break;
      parts.push(part);
      length += part.length;
    }
  } finally {
    tidily("A picked file was not closed.", file.close);
  }
  if (length > CV_FILE_BYTES_MAX) return "tooBig";
  const whole = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** Reads a picked file once and tries to delete the copy even if the read fails. */
export async function readPicked({
  size = 0,
  copy,
  open,
  drop,
}: OnPhone): Promise<Awaited<PickedFile["reading"]>> {
  try {
    if (size > CV_FILE_BYTES_MAX) return "tooBig";
    await copy?.();
    const bytes = await readUpTo(open());
    // Some apps that keep files give nothing where they said there is something.
    return bytes.length === 0 && size > 0 ? "unread" : bytes;
  } catch {
    // The card says that the phone could not read it, over the button that picks one again.
    return "unread";
  } finally {
    tidily(COPY_LEFT, drop);
  }
}

const ENDING = /\.[^.\s]{1,10}$/u;
const MARK = /^\p{M}/u;

/** The letters of `text`, each with the marks that stand on it. */
function lettersOf(text: string): readonly string[] {
  const letters: string[] = [];
  for (const unit of unitsOf(text))
    if (MARK.test(unit) && letters.length > 0) letters.push((letters.pop() ?? "") + unit);
    else letters.push(unit);
  return letters;
}

/** What the file is called on the computer: its own `name`, shorter where that is too long and with the
 * same ending, or `otherwise` where nothing of it is left. */
export function fileNameOf(name: string, otherwise: string): string {
  if (name.trim() === "") return otherwise;
  if (name.length <= FILE_NAME_MAX) return name;
  const [ending = ""] = ENDING.exec(name) ?? [];
  let short = "";
  for (const letter of lettersOf(name.slice(0, name.length - ending.length))) {
    if (short.length + letter.length + ending.length > FILE_NAME_MAX) break;
    short += letter;
  }
  return short === "" ? otherwise : short + ending;
}
