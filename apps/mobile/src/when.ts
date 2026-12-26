// When something happened, as short as a row needs.
import type { Language } from "./languages.ts";

/** The digits 0 to 9 in Arabic too, as the desktop shows them until the person asks for others. */
export const LOCALE: Readonly<Record<Language, string>> = { en: "en", ar: "ar-u-nu-latn" };

const sameDay = (one: Date, two: Date) => one.toDateString() === two.toDateString();

/** The time of day today, and the date before that. */
export function whenShort(then: Date, now: Date, language: Language): string {
  const style = sameDay(then, now)
    ? ({ hour: "numeric", minute: "2-digit" } as const)
    : ({ day: "numeric", month: "short" } as const);
  return new Intl.DateTimeFormat(LOCALE[language], style).format(then);
}
