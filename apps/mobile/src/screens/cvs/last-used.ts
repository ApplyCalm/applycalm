import type { TFunction } from "i18next";
import { calendarDay } from "../../ago.ts";
import type { Language } from "../../languages.ts";

interface Used {
  /** When an application last used the CV, or null before any did. */
  readonly at: string | null;
  readonly now: number;
  readonly language: Language;
}

/** When an application last used a CV, by the day. */
export function lastUsed(t: TFunction, { at, now, language }: Used): string {
  if (at === null) return t("cvs.notUsed");
  const date = calendarDay(at, now, language);
  if (date === "today") return t("cvs.usedToday");
  if (date === "yesterday") return t("cvs.usedYesterday");
  return t("cvs.usedOn", { date });
}
