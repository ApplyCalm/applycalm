// How long the counts are kept, in the person's words, and which change deletes some of them.
import type { TFunction } from "i18next";
import type { KeptDays } from "../../../shared/usage.ts";
import { count, daysLong, type Locale } from "../../format.ts";

export function keptWords(t: TFunction, days: KeptDays, locale: Locale): string {
  if (days === null) return t("usage.keeping.always");
  if (days === 92) return t("usage.keeping.quarter", { n: count(3, locale) });
  return days === 365 ? t("usage.keeping.year") : daysLong(days, locale);
}

/** Whether keeping the counts for `next` deletes some that `kept` still keeps. */
export const shortens = (kept: KeptDays, next: KeptDays): boolean =>
  next !== null && (kept === null || next < kept);
