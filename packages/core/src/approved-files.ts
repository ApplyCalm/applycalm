// The names of an approved CV's files in its application's folder (ARCHITECTURE §6.1, §7). The
// person's own file stands in a folder of its own, as it may be named resume.pdf too.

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

/**
 * What a form gets of the approved `file`. The person's own goes as they made it. Of ApplyCalm's
 * two, the Word copy goes before the PDF when `wordFirst` says many sites misread the letters in
 * that (word-copy.ts).
 */
export function toAttach(file: string, wordFirst: boolean): ToAttach {
  if (isOwnCv(file))
    return { cv: file, otherCvs: wordFirst ? [MADE_DOCX, MADE_PDF] : [MADE_PDF, MADE_DOCX] };
  return wordFirst ? { cv: MADE_DOCX, otherCvs: [MADE_PDF] } : { cv: file };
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
