// Whether a page that names cv.pdf says that it did not take the file, on its line or beside it.

const TOO_LARGE = String.raw`\btoo (large|big)\b`;
const FAILED = new RegExp(
  String.raw`\b(invalid|rejected|fail(ed|ure)?|errors?|unable to|fehlgeschlagen|erreur|errore|erro|mislukt)\b|\b(could|was|were|did)(n['’]t| not)\b|${TOO_LARGE}|échou|échec|falló|تعذر|فشل|خطأ`,
  "iu",
);
/** Words that say so of the file they name. Beside a file they can be a hint, such as its limit. */
const REFUSED = /\b(unable|cannot|fails)\b|\bcan(n['’]t| not|['’]t)\b/iu;
/** Words of a line that speaks of a file, so an error of something else says nothing of the CV. */
const OF_A_FILE =
  /\b(files?|uploads?|uploaded|uploading|attach\w*|cv|resume|datei(en)?|lebenslauf|fichiers?|archivos?|arquivos?)\b|résumé|ملف|رفع|تحميل|سيرة|مرفق/iu;

/** A line without its vowel marks, and without the words that say nothing went wrong. */
const plainly = (line: string) =>
  line.replaceAll(/\p{M}/gu, "").replaceAll(/\b(no|without( any)?) errors?\b/giu, "");

const FIELD = /^\s*- '?(textbox|combobox|checkbox|radio|spinbutton|listbox|slider|switch)\b/;
const OTHER_FILE = /[\w)-]\.(pdf|docx?|odt|rtf|txt|png|jpe?g)\b/i;
const ONE_FILE = /^\s*- '?(listitem|group)\b/;
const indent = (line: string) => line.search(/\S/);

/** The lines under the one at `start`, with it. */
function under(lines: readonly string[], start: number): readonly string[] {
  const depth = indent(lines[start] ?? "");
  const after = lines.findIndex((line, at) => at > start && indent(line) <= depth);
  return lines.slice(start, after === -1 ? lines.length : after);
}

/** What the page shows with the file at `at`: as far out as no other field and no other file is. */
function aroundFile(lines: readonly string[], at: number): readonly string[] {
  let [start, around] = [at, under(lines, at)];
  while (!ONE_FILE.test(lines[start] ?? "")) {
    const depth = indent(lines[start] ?? "");
    const parent = lines.findLastIndex((line, index) => index < start && indent(line) < depth);
    if (parent === -1) break;
    const wider = under(lines, parent);
    const others = wider.filter((_line, index) => parent + index !== at);
    const isOther = (line: string) =>
      FIELD.test(line) || OTHER_FILE.test(line.replaceAll("cv.pdf", ""));
    if (others.some(isOther) || others.filter((line) => line.includes("/accept:")).length > 1)
      break;
    [start, around] = [parent, wider];
  }
  return around;
}

/** Whether the line at `at`, which names cv.pdf, or a line around the file says it was not taken. */
export function saysCvFailed(lines: readonly string[], at: number): boolean {
  const own = plainly(lines[at] ?? "");
  if (FAILED.test(own) || REFUSED.test(own)) return true;
  return aroundFile(lines, at)
    .map(plainly)
    .some((line) => FAILED.test(line) && OF_A_FILE.test(line));
}
