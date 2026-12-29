// What is left of a page's words once the words a field holds are out of them, so the question the
// person points at never says what they, or the agent, answered (ARCHITECTURE §4.2).
import { partsOf, textOf } from "./read-line.ts";

const spaced = (words: string) => words.replaceAll(/\s+/g, " ").trim();
const squashed = (words: string) => words.replaceAll(/\s/g, "").toLowerCase();
const says = (words: string) => /[\p{L}\p{N}]/u.test(words);
const escaped = (words: string) => words.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

// Scripts that put no space between words, so nothing tells where one begins.
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;

/** The pattern of `held` as a page's words hold it whole. */
function wholly(held: string): RegExp {
  const letters = Array.from(held);
  const [first = "", last = ""] = [letters[0], letters.at(-1)];
  const stands = (edge: string) => letters.length > 1 && UNSPACED.test(edge);
  const before = stands(first) ? "" : "(?<![\\p{L}\\p{N}])";
  const after = stands(last) ? "" : "(?![\\p{L}\\p{N}])";
  // A short one is a name only as it was written, as "Ana" is.
  const flags = letters.length < LEAST ? "gu" : "giu";
  return new RegExp(`${before}${escaped(held)}${after}`, flags);
}

/** `words` without each of `held` that stands in them whole. */
export function without(words: string, held: readonly string[]): string {
  const longest = held.map(spaced).filter(says);
  longest.sort((one, other) => other.length - one.length);
  let left = spaced(words);
  for (const each of longest) left = left.replaceAll(wholly(each), " ");
  left = spaced(left);
  // Marks alone, as the brackets around a value, say nothing.
  return says(left) ? left : "";
}

/** `name` without the words `shown` on its button, which it can say as they are or in another order. */
export function withoutShown(name: string, shown: string): string {
  const left = without(name, [shown]);
  if (left !== spaced(name)) return left;
  const words = shown.match(/[\p{L}\p{N}]+/gu) ?? [];
  // Where some are missing, they are no answer it says, as "Select your degree" is none.
  return words.every((word) => without(name, [word]) !== left) ? without(name, words) : left;
}

/** Whether two texts read the same, whatever their spaces and capitals. */
export const same = (one: string, other: string) => squashed(one) === squashed(other);
const CHOSEN = /\b(?:selected|chosen|current(?:ly)?)\b|محدد|مختار/iu;

/**
 * The words before the answer in a label the page alone says, as "Choose date" in "Choose date,
 * selected date is May 12". None when they may be the answer, and all when `shown` says them too.
 */
export function beforeAnswer(label: string, shown: string): string {
  if (same(label, shown)) return label;
  const [first = ""] = label.replace(/^[^\p{L}\p{N}]+/u, "").split(/[,:;(،؛，：（]|\s[-–—]\s/u);
  return CHOSEN.test(first) || /\p{Nd}/u.test(first) ? "" : first.trim();
}

const EMAIL = /[^\s@<(]+@[^\s@]+\.[^\s@)>,;]+/u;
const FILE =
  /[\p{L}\p{N})_-]\.(?:pdf|docx?|odt|rtf|txt|pages|md|png|jpe?g|webp|heic|zip)(?![\p{L}\p{N}])/iu;
const LONG_NUMBER = /[+(]{0,2}(?:\p{Nd}[\s()+./-]{0,2}){5,}\p{Nd}/u;
// A date, or two years or amounts, as a question can say them.
const SAID_NUMBER =
  /^(?:\p{Nd}{1,4}([./-])\p{Nd}{1,2}\1\p{Nd}{1,4}|\p{Nd}{4,6}\s?[/-]\s?\p{Nd}{4,6})$/u;

/** Whether `words` hold what a person gives, as an email address, a file's name or a phone number. */
export const tellsPerson = (words: string): boolean =>
  EMAIL.test(words) || FILE.test(words) || LONG_NUMBER.test(words);

/** A page's `words` without the email addresses and the phone numbers in them. */
export function withoutPersonal(words: string): string {
  const left = spaced(
    words
      .replaceAll(new RegExp(EMAIL, "gu"), " ")
      .replaceAll(new RegExp(LONG_NUMBER, "gu"), (found) =>
        SAID_NUMBER.test(found.trim()) ? found : " ",
      ),
  );
  return says(left) ? left : "";
}

/** Whether `words` hold a file's name, which can have words of its own before it. */
export const namesFile = (words: string): boolean => FILE.test(words);

/** Values shorter than this are common words, but for a name, which begins as names do. */
const LEAST = 4;
const NAME = /^(?:\p{Lu}|(?!\p{ASCII})\p{L})/u;
const COMMON: ReadonlySet<string> = new Set(["yes", "no", "n/a", "نعم", "لا", "كلا"]);

/** Those of `held` that a page would not say of its own accord, as it says "Yes". */
export const telling = (held: readonly string[]) =>
  held
    .map(spaced)
    .filter(
      (words) =>
        words.length >= LEAST ||
        (words.length > 1 && NAME.test(words) && !COMMON.has(words.toLowerCase())),
    );

/** `tree` with no text on a line that says only one of `held`, as a drawn list shows its answer. */
export function treeWithout(tree: string, held: readonly string[]): string {
  const values = new Set(held.filter(says).map(squashed));
  if (values.size === 0) return tree;
  const lines = tree.split("\n").map((line) => {
    const parts = partsOf(line);
    if (parts === undefined || !parts.tail.startsWith(": ")) return line;
    if (!values.has(squashed(textOf(parts.tail.slice(2))))) return line;
    return line.slice(0, line.length - parts.tail.length);
  });
  return lines.join("\n");
}
