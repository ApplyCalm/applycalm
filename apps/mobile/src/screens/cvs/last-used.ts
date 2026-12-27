import type { TFunction } from "i18next";
import { dayNumber } from "../../ago.ts";
import type { Language } from "../../languages.ts";
import { LOCALE } from "../../when.ts";

interface Used {
  /** When an application last used the CV, or null before any did. */
  readonly at: string | null;
  readonly now: number;
  readonly language: Language;
}

/** When an application last used a CV, by the day. */
export function lastUsed(t: TFunction, { at, now, language }: Used): string {
  if (at === null) return t("cvs.notUsed");
  const then = Date.parse(at);
  const days = dayNumber(now) - dayNumber(then);
  if (days <= 0) return t("cvs.usedToday");
  if (days === 1) return t("cvs.usedYesterday");
  const sameYear = new Date(then).getFullYear() === new Date(now).getFullYear();
  const date = new Intl.DateTimeFormat(LOCALE[language], {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(then);
  return t("cvs.usedOn", { date });
}
