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

/** The code `tag` stands for, which may join its parts with an underscore, as ar_EG does. */
export function codeOfTag(tag: string): string | undefined {
  const code = tag.replaceAll("_", "-");
  return isLanguageCode(code) ? code : undefined;
}

const ARABIC = /\p{Script=Arabic}/u;
const ARABIC_LETTER = /(?=\p{L})\p{Script=Arabic}/u;

/** The standard code for a text whose language nobody knows. */
export const UNKNOWN_LANGUAGE = "und";

/** The language of `text` by its letters alone: Arabic when it has an Arabic letter, else English. */
export const languageOf = (text: string): "ar" | "en" => (ARABIC_LETTER.test(text) ? "ar" : "en");

/** The kind of letters `text` is in. */
const lettersOf = (text: string) => {
  if (ARABIC_LETTER.test(text)) return "Arab";
  return /[^\P{L}\p{Script=Latin}]/u.test(text) ? "other" : "Latn";
};

// The letters of each script a language is mostly written in. Some engines call Urdu's Aran.
const SCRIPTS: ReadonlyMap<string, RegExp> = new Map([
  ["Latn", /\p{Script=Latin}/u],
  ["Arab", /\p{Script=Arabic}/u],
  ["Aran", /\p{Script=Arabic}/u],
  ["Cyrl", /\p{Script=Cyrillic}/u],
  ["Grek", /\p{Script=Greek}/u],
  ["Hebr", /\p{Script=Hebrew}/u],
  ["Armn", /\p{Script=Armenian}/u],
  ["Geor", /\p{Script=Georgian}/u],
  ["Ethi", /\p{Script=Ethiopic}/u],
  ["Deva", /\p{Script=Devanagari}/u],
  ["Beng", /\p{Script=Bengali}/u],
  ["Guru", /\p{Script=Gurmukhi}/u],
  ["Gujr", /\p{Script=Gujarati}/u],
  ["Orya", /\p{Script=Oriya}/u],
  ["Taml", /\p{Script=Tamil}/u],
  ["Telu", /\p{Script=Telugu}/u],
  ["Knda", /\p{Script=Kannada}/u],
  ["Mlym", /\p{Script=Malayalam}/u],
  ["Sinh", /\p{Script=Sinhala}/u],
  ["Thai", /\p{Script=Thai}/u],
  ["Laoo", /\p{Script=Lao}/u],
  ["Khmr", /\p{Script=Khmer}/u],
  ["Mymr", /\p{Script=Myanmar}/u],
  ["Tibt", /\p{Script=Tibetan}/u],
  ["Hans", /[\p{Script=Han}\p{Script=Bopomofo}]/u],
  ["Hant", /[\p{Script=Han}\p{Script=Bopomofo}]/u],
  ["Jpan", /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ["Kore", /[\p{Script=Hangul}\p{Script=Han}]/u],
]);

const scriptOf = (code: string) => new Intl.Locale(code).maximize().script ?? "";
const writtenInArabic = (code: string) => ["Arab", "Aran"].includes(scriptOf(code));

const hasLetters = (text: string) => /\p{L}/u.test(text);
// A letter Arabic's own alphabet lacks, as Persian, Urdu and Kurdish have.
const BEYOND_ARABIC = /(?![\u0621-\u063A\u0641-\u064A])(?=\p{L})\p{Script=Arabic}/u;

/**
 * Whether `text` may be in the language with `code`: its letters are that one's, beside Latin ones
 * as in "React", or it has none. A script the table lacks may hold any but Latin and Arabic ones.
 */
export function mayBeIn(text: string, code: string): boolean {
  if (!hasLetters(text)) return true;
  const own = SCRIPTS.get(scriptOf(code));
  const beyond = text.match(/[^\P{L}\p{Script=Latin}\p{Script=Common}]/gu) ?? [];
  if (beyond.length === 0) return own?.test("a") === true;
  return own === undefined ? !ARABIC.test(text) : beyond.every((letter) => own.test(letter));
}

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
  if (expected === null || !writtenInArabic(expected)) return "ar";
  return asked === "ar" ? expected : UNKNOWN_LANGUAGE;
}
