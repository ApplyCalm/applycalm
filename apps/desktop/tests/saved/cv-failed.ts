// Whether a page that names cv.pdf says that it did not take the file, on its line or beside it.
import { depthOf } from "@applycalm/browser-engine/read-line";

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

/** A line of a read without its ref, its state and its depth, which change on their own. */
export const bareOf = (line: string): string => line.replaceAll(/ \[[^\]"]*\]/g, "").trim();

const FIELD = /^\s*- '?(textbox|combobox|checkbox|radio|spinbutton|listbox|slider|switch)\b/;
const OTHER_FILE = /[\w)-]\.(pdf|docx?|odt|rtf|txt|png|jpe?g)\b/i;
const ONE_FILE = /^\s*- '?(listitem|group)\b/;

/** The lines under the one at `start`, with it. */
export function under(lines: readonly string[], start: number): readonly string[] {
  const depth = depthOf(lines[start] ?? "");
  const after = lines.findIndex((line, at) => at > start && depthOf(line) <= depth);
  return lines.slice(start, after === -1 ? lines.length : after);
}

/** What the page shows with the file at `at`: as far out as no other field and no other file is. */
function aroundFile(lines: readonly string[], at: number): readonly string[] {
  let [start, around] = [at, under(lines, at)];
  while (!ONE_FILE.test(lines[start] ?? "")) {
    const depth = depthOf(lines[start] ?? "");
    const parent = lines.findLastIndex((line, index) => index < start && depthOf(line) < depth);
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

// A page can keep a file whose answers it could not read, or which it cannot show.
const ONLY_READS = /\b(extract|pars(e|ed|ing)|auto-?(read|fill)|preview|display)\b/iu;
const NOT_TAKEN =
  /\b(not|n['’]t|cannot|unable to|fail(ed|s)? to)( be)? (upload|attach|accept)|\bupload(ing)?( has| was)? failed|\b(rejected|refused)\b/iu;

const SENTENCES = /(?<=[.!?؟;]["”]?)\s+|\s+[-–—]\s+|,?\s+but\s+/iu;

/** What `line` says of the file itself: less each part that only tells of reading it. */
const ofTheFile = (line: string): string =>
  line
    .split(SENTENCES)
    .filter((part) => !ONLY_READS.test(part) || NOT_TAKEN.test(part))
    .join(" ");

const saysOf = (line: string): string => plainly(ofTheFile(line));

/** How many of `lines` say what `line` does. */
const copiesIn = (lines: readonly string[], line: string): number =>
  lines.filter((one) => bareOf(one) === bareOf(line)).length;

/**
 * The lines that say the file at `at` was not taken, less their refs and depth: those around it,
 * and those anywhere that name cv.pdf. What the page already said `before` the file is a hint.
 */
export function failuresBy(
  lines: readonly string[],
  at: number,
  before: readonly string[] = [],
): readonly string[] {
  const near = aroundFile(lines, at).filter((line) => FAILED.test(saysOf(line)));
  const named = lines.filter(
    (line) => line.includes("cv.pdf") && (FAILED.test(saysOf(line)) || REFUSED.test(saysOf(line))),
  );
  return [...new Set([...near, ...named])]
    .filter((line) => OF_A_FILE.test(saysOf(line)))
    .filter((line) => copiesIn(lines, line) > copiesIn(before, line))
    .map(bareOf);
}

/** Whether the `lines` of a dialog over the form say that the file was not taken. */
export const dialogRefuses = (lines: readonly string[]): boolean =>
  lines
    .map(saysOf)
    .some((line) => OF_A_FILE.test(line) && (FAILED.test(line) || REFUSED.test(line)));

/** Whether the line at `at`, which names cv.pdf, or a line around the file says it was not taken. */
export function saysCvFailed(
  lines: readonly string[],
  at: number,
  before: readonly string[],
): boolean {
  const line = lines[at] ?? "";
  const rest = ofTheFile(line);
  // A line that names the file only as it says that it could not be read is no sign of it.
  const own = plainly(rest.includes("cv.pdf") ? rest : line);
  if (FAILED.test(own) || REFUSED.test(own)) return true;
  return failuresBy(lines, at, before).length > 0;
}
