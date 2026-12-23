// Which CVs are saved as a Word file beside their PDF (ARCHITECTURE §12.4).
import { codeOfTag } from "@applycalm/core/languages";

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
