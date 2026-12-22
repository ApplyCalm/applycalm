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

/** The language of `text`: Arabic when it has an Arabic letter, else English. */
export const languageOf = (text: string): "ar" | "en" => (ARABIC.test(text) ? "ar" : "en");

/** The kind of letters `text` is in. */
const lettersOf = (text: string) => {
  if (ARABIC.test(text)) return "Arab";
  return /[^\P{L}\p{Script=Latin}]/u.test(text) ? "other" : "Latn";
};

const lettersIn = (code: string) => {
  const { script } = new Intl.Locale(code).maximize();
  return script === "Arab" || script === "Latn" ? script : "other";
};

/**
 * The language of `text`, which the person wrote where `expected` is written: that one when the
 * text's letters are its own, as German's are Latin ones, else what the letters say alone.
 */
export const languageIn = (text: string, expected: string): string =>
  lettersOf(text) === lettersIn(expected) ? expected : languageOf(text);
