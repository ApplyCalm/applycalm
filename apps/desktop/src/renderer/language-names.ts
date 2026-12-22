// Languages by name, in the app's language, for a list to pick one from and for the cards that
// name one (ARCHITECTURE §12.5). The names are the platform's own, so any language has one.
import { canonicalCode, isLanguageCode } from "@applycalm/core/languages";
import { type Language, LANGUAGES } from "../shared/languages.ts";

/** The name of the language with `code` in the app's language, or `code` where it has none. */
export function nameOfLanguage(code: string, language: Language): string {
  if (!isLanguageCode(code)) return code;
  return new Intl.DisplayNames(language, { type: "language" }).of(code) ?? code;
}

/** The languages of the app's own screens to pick from, each by its own name. */
export const screenLanguages = () =>
  LANGUAGES.map((value) => ({ value, label: nameOfLanguage(value, value) }));

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

// Languages a job may ask for that have no two-letter code. The platform names hundreds more, old
// ones among them, so the list names these alone.
const LONGER = "ast bho ceb ckb fil gsw haw kab kea kok mai mni nso pcm sat tet yue zgh".split(" ");

/** Every code of two letters or of LONGER the platform names, once for each language: no old code. */
function namedCodes(language: Language): string[] {
  const names = new Intl.DisplayNames(language, { type: "language", fallback: "none" });
  const short = LETTERS.flatMap((first) => LETTERS.map((second) => first + second));
  return [...short, ...LONGER].filter(
    (code) => canonicalCode(code) === code && names.of(code) !== undefined,
  );
}

/**
 * Every language to pick from, by name: those of `first` in their order, then the others by name.
 * Two codes with one name, as Akan's have, are one choice.
 */
export function languageChoices(first: readonly string[], language: Language) {
  const lead = new Set(first.filter(isLanguageCode).map(canonicalCode));
  const named = (code: string) => ({ code, name: nameOfLanguage(code, language) });
  const others = namedCodes(language)
    .filter((code) => !lead.has(code))
    .map(named)
    .toSorted((a, b) => a.name.localeCompare(b.name, language));
  const all = [...[...lead].map(named), ...others];
  return all.filter(({ name }, at) => all.findIndex((other) => other.name === name) === at);
}
