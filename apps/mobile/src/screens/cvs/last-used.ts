import type { TFunction } from "i18next";
import { dayOf } from "../../ago.ts";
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
  const { days, date } = dayOf(at, now, language);
  if (days <= 0) return t("cvs.usedToday");
  if (days === 1) return t("cvs.usedYesterday");
  return t("cvs.usedOn", { date: date() });
}
