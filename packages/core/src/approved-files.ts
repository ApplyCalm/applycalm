// The names of an approved CV's files in its application's folder (ARCHITECTURE §6.1, §7). The
// person's own file stands in a folder of its own, as it may be named resume.pdf too.

import { codeOfLanguage } from "./languages.ts";

export const OWN_CV_FOLDER = "original";
export const MADE_PDF = "resume.pdf";
export const MADE_DOCX = "resume.docx";

/** Where the application keeps the person's own file `name`, from its folder on every system. */
export const ownCvPath = (name: string) => `${OWN_CV_FOLDER}/${name}`;

/** Whether the approved `file` is the person's own, and not one ApplyCalm made. */
export const isOwnCv = (file: string) => file.startsWith(`${OWN_CV_FOLDER}/`);

/** The name of the approved `file`, as the person and the employer see it. */
export const cvFileShown = (file: string) =>
  isOwnCv(file) ? file.slice(OWN_CV_FOLDER.length + 1) : file;

// A name alone, with nothing that leads to another folder or, on Windows, to another drive.
const NAME = /^(?!\.{1,2}$)[^\\/:]+$/u;

/**
 * Whether an approval may name `file`: ApplyCalm's own, or the person's in its folder. The database
 * may be another's, so a name is checked before a path is made of it.
 */
export const isApprovedFile = (file: string) =>
  file === MADE_PDF || file === MADE_DOCX || (isOwnCv(file) && NAME.test(cvFileShown(file)));

/** The file a form gets first, and those of the same CV for one that doesn't take its type. */
export interface ToAttach {
  readonly cv: string;
  readonly otherCvs?: readonly string[];
}

// The scripts whose letters pdf.js reads back whole and in order from a PDF that Chromium prints.
// It loses or moves letters of every other one tried, such as Arabic, Hebrew and Hindi, and gives
// a lookalike's code for common Japanese and simplified Chinese letters, such as 長 and 门.
const READ_BACK = "Latn Cyrl Grek Armn Geor Ethi Thai Hant Kore".split(" ");

/** Whether a CV in `language` needs a Word file, as an application system misreads its PDF. */
export function needsWordCopy(language: string): boolean {
  const code = codeOfLanguage(language);
  if (code === undefined) return false;
  const { script } = new Intl.Locale(code).maximize();
  return script === undefined || !READ_BACK.includes(script);
}

/** When a form gets the Word copy: before the PDF, after it, or never, as it is no copy of the CV. */
export type WordCopy = "first" | "last" | "none";

const MADE = {
  first: [MADE_DOCX, MADE_PDF],
  last: [MADE_PDF, MADE_DOCX],
  none: [MADE_PDF],
} as const;

/**
 * What a form gets of the approved `file`. The person's own goes as they made it, with ApplyCalm's
 * for a form that doesn't take its type. Of those two, the Word copy goes when `word` says.
 */
export function toAttach(file: string, word: WordCopy): ToAttach {
  if (isOwnCv(file)) return { cv: file, otherCvs: MADE[word] };
  return word === "first" ? { cv: MADE_DOCX, otherCvs: [MADE_PDF] } : { cv: file };
}

type Event =
  | { readonly kind: "attached"; readonly field: string; readonly file: string }
  | { readonly kind: string };

/** The files each field of the form holds after `events`, the field attached to last at the end. */
export function filesHeld(events: readonly Event[]): string[] {
  const held = new Map<string, string>();
  for (const event of events) {
    if (!("file" in event) || !("field" in event) || event.kind !== "attached") continue;
    held.delete(event.field);
    held.set(event.field, event.file);
  }
  return [...held.values()];
}

/** The last of the files a form `held` that is the approved CV, in any of its files. */
export const heldCvFile = (held: readonly string[], approved: string) =>
  held.findLast((file) => file === approved || file === MADE_PDF || file === MADE_DOCX);
