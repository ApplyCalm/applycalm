// Which CVs are saved as a Word file beside their PDF, and when a form gets that file first
// (ARCHITECTURE §12.4).
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { MADE_DOCX } from "@applycalm/core/approved-files";
import { codeOfTag } from "@applycalm/core/languages";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { savedIn } from "./cv-saved.ts";
import { isMissing } from "./file-errors.ts";

// The scripts whose letters pdf.js reads back whole and in order from a PDF that Chromium prints.
// It loses or moves letters of every other one tried, such as Arabic, Hebrew and Hindi, and gives
// a lookalike's code for common Japanese and simplified Chinese letters, such as 長 and 门.
const READ_BACK = "Latn Cyrl Grek Armn Geor Ethi Thai Hant Kore".split(" ");

/** Whether a CV in `language` needs a Word file, as an application system misreads its PDF. */
export function needsWordCopy(language: string): boolean {
  const code = codeOfTag(language);
  if (code === undefined) return false;
  const { script } = new Intl.Locale(code).maximize();
  return script === undefined || !READ_BACK.includes(script);
}

/**
 * Whether the Word copy in an application's folder `at` goes to a form before the PDF: the CV
 * approved last needs one, and the file there is the copy of that CV. A restored backup or another
 * program may have put another file in its place.
 */
export async function wordGoesFirst(at: string): Promise<boolean> {
  const saved = await savedIn(at);
  if (saved === null || !needsWordCopy(saved.printed.language)) return false;
  const file = join(at, MADE_DOCX);
  try {
    const made = cvDocx(saved.printed);
    const seen = await lstat(file);
    // A link's own folder is not the approval's, so what it leads to may change.
    if (!seen.isFile() || seen.size !== made.byteLength) return false;
    return (await readFile(file)).equals(made);
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}
