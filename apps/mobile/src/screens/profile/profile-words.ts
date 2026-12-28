// The years of a job or a study and the pay a person looks for, in words.
import type { Salary } from "@applycalm/core/preferences";
import type { TFunction } from "i18next";
import { isolated } from "../../isolated.ts";
import type { Language } from "../../languages.ts";
import { LOCALE } from "../../when.ts";

interface Years {
  readonly from?: number;
  readonly to?: number;
}

/** When a job was, such as "From 2019 to 2022". One the person still has says since when, and one an
 * import left without a start shows its last year alone. */
export function jobYears(t: TFunction, { from, to }: Years): string | undefined {
  if (from === undefined) return to === undefined ? undefined : String(to);
  return to === undefined ? t("profile.toNow", { from }) : t("profile.years", { from, to });
}

/** The pay in words, or undefined for a salary with neither end. */
export function salaryWords(
  t: TFunction,
  { low, high, currency, per }: Salary,
  language: Language,
): string | undefined {
  const count = (value: number) => new Intl.NumberFormat(LOCALE[language]).format(value);
  const money = (value: number) => isolated(`${count(value)} ${currency}`);
  const monthly = per === "month";
  if (low !== undefined && high !== undefined) {
    const range = { low: count(low), high: money(high) };
    return monthly ? t("profile.pay.rangeMonth", range) : t("profile.pay.rangeYear", range);
  }
  if (low !== undefined) {
    const least = { amount: money(low) };
    return monthly ? t("profile.pay.leastMonth", least) : t("profile.pay.leastYear", least);
  }
  if (high === undefined) return undefined;
  const most = { amount: money(high) };
  return monthly ? t("profile.pay.mostMonth", most) : t("profile.pay.mostYear", most);
}
