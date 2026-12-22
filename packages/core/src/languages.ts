// Languages by their codes, as a posting, a saved answer and an application keep them
// (ARCHITECTURE §12.1, §12.5).
import { Schema } from "effect";

/** A language's code: the language, then its script and its region where they matter, as in pt-BR. */
export const LanguageCode = Schema.String.check(
  Schema.isPattern(/^[A-Za-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|\d{3}))?$/),
);

/** Whether `code` is written as a language's code, as a CV's language may be any words. */
export const isLanguageCode = Schema.is(LanguageCode);

/** The one spelling of a language's code, so "EN" and "en" are one language. */
export const canonicalCode = (code: string): string => Intl.getCanonicalLocales(code)[0] ?? code;

const ARABIC = /\p{Script=Arabic}/u;

/** The standard code for a text whose language nobody knows. */
export const UNKNOWN_LANGUAGE = "und";

/** The language of `text` by its letters alone: Arabic when it has an Arabic letter, else English. */
export const languageOf = (text: string): "ar" | "en" => (ARABIC.test(text) ? "ar" : "en");

const ARABIC_LETTER = /(?=\p{L})\p{Script=Arabic}/u;

/** The kind of letters `text` is in. */
const lettersOf = (text: string) => {
  if (ARABIC_LETTER.test(text)) return "Arab";
  return /[^\P{L}\p{Script=Latin}]/u.test(text) ? "other" : "Latn";
};

const lettersIn = (code: string) => {
  const { script } = new Intl.Locale(code).maximize();
  return script === "Arab" || script === "Latn" ? script : "other";
};

const hasLetters = (text: string) => /\p{L}/u.test(text);
// A letter Arabic's own alphabet lacks, as Persian, Urdu and Kurdish have.
const BEYOND_ARABIC = /(?![\u0621-\u063A\u0641-\u064A])(?=\p{L})\p{Script=Arabic}/u;

/** Whether `text` may be in the language with `code`: its letters are that one's, or it has none. */
export const mayBeIn = (text: string, code: string): boolean =>
  !hasLetters(text) || lettersOf(text) === lettersIn(code);

/**
 * The language of `text`, which the person typed where `expected` is asked for. People answer in
 * English on a German form too, so Latin letters are known only on an English one, and Arabic's
 * letters anywhere but on a form in another language written with them.
 */
export function languageIn(text: string, expected: string | null): string {
  if (!hasLetters(text)) return expected ?? UNKNOWN_LANGUAGE;
  const asked = expected === null ? undefined : new Intl.Locale(expected).language;
  const letters = lettersOf(text);
  if (letters === "Latn" && expected !== null && asked === "en") return expected;
  if (letters !== "Arab" || BEYOND_ARABIC.test(text.normalize("NFKC"))) return UNKNOWN_LANGUAGE;
  if (expected === null || lettersIn(expected) !== "Arab") return "ar";
  return asked === "ar" ? expected : UNKNOWN_LANGUAGE;
}
