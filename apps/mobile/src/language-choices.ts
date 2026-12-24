// The languages to apply in, for the list the person searches (the desktop's
// renderer/language-names.ts and LanguageSelect.tsx).
import { nameOfLanguage } from "./language-names.ts";
import NAMES from "./language-names.json" with { type: "json" };
import { type Language, LANGUAGES } from "./languages.ts";

export interface LanguageChoice {
  readonly code: string;
  readonly name: string;
}

// As core's languages.ts has it, whose other patterns the phone's engine may not take.
const CODE = /^[A-Za-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|\d{3}))?$/;

/** Whether `code` is written as a language's code. A CV can keep its language as a word. */
export const isCode = (code: string): boolean => CODE.test(code);

/** Codes that stand for a language with a newer code, which the desktop's list leaves out too. */
const OLD: ReadonlySet<string> = new Set("in iw ji jw mo sh tl".split(" "));

/**
 * Every language by name: those of `first` in their order, then the app's own, then the others.
 * language-names.json has them by name already, as the phone's engine has no toSorted. Two codes
 * with one name, as Akan's have, are one choice.
 */
export function languageChoices(first: readonly string[], language: Language): LanguageChoice[] {
  const named = (code: string) => ({ code, name: nameOfLanguage(code, language) ?? code });
  const others = Object.keys(NAMES[language])
    .filter((code) => !OLD.has(code))
    .map(named);
  const names = new Set<string>();
  return [...[...first.filter(isCode), ...LANGUAGES].map(named), ...others].filter(({ name }) => {
    const fresh = !names.has(name);
    names.add(name);
    return fresh;
  });
}

const MARKS = /[\u0300-\u036f\u064b-\u065f\u0670]/g;
/** Letters without their case and marks, as people type them in a search. */
export const plain = (text: string) =>
  text.normalize("NFD").replace(MARKS, "").toLowerCase().trim();

/** The languages whose name holds what the person typed. */
export const languagesWith = (choices: readonly LanguageChoice[], typed: string) =>
  choices.filter(({ name }) => plain(name).includes(plain(typed)));
