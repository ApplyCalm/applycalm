// The pay a person looks for, in words.
import type { Salary } from "@applycalm/core/preferences";
import type { TFunction } from "i18next";
import { type Locale, money, moneyRange } from "../format.ts";

/** The range in words, or undefined for a salary with neither end. */
function amounts(t: TFunction, locale: Locale, salary: Salary): string | undefined {
  const { low, high, currency } = salary;
  if (low !== undefined && high !== undefined) return moneyRange({ low, high, currency }, locale);
  if (low !== undefined) return t("preferences.atLeast", { amount: money(low, currency, locale) });
  if (high !== undefined) return t("preferences.upTo", { amount: money(high, currency, locale) });
  return undefined;
}

/** The salary in words, or undefined for one with neither end. */
export function salaryText(t: TFunction, locale: Locale, salary: Salary): string | undefined {
  const amount = amounts(t, locale, salary);
  if (amount === undefined) return undefined;
  return salary.per === "month"
    ? t("preferences.aMonth", { amount })
    : t("preferences.aYear", { amount });
}
