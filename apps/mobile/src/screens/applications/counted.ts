// The number of applications behind a choice, for the eye and for a screen reader.
import type { TFunction } from "i18next";
import type { Language } from "../../languages.ts";
import { LOCALE } from "../../when.ts";

const written = (count: number, language: Language): string =>
  new Intl.NumberFormat(LOCALE[language]).format(count);

/** The words of a choice with its number, and alone while it has none. */
export const counted = (words: string, count: number, language: Language): string =>
  count === 0 ? words : `${words} ${written(count, language)}`;

/** The number alone, and what a screen reader says for it after the words of the choice. */
export function countOf(t: TFunction, count: number, language: Language) {
  const short = written(count, language);
  return { short, spoken: t("applications.counted", { count, number: short }) };
}
