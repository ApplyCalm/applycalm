// The words of the Usage page, each from a message key written out in full.
import type { TFunction } from "i18next";
import type { Language } from "../../../shared/settings.ts";
import type { NamedSetup } from "../../../shared/setups.ts";
import type { UsagePrice, UsageRow, WorkedOn } from "../../../shared/usage.ts";
import { clock, compact, count, dayMonth, dollars, listed, type Locale } from "../../format.ts";
import { providerName } from "../providers/provider-words.ts";
import type { Bucket, Figures, Kinds, Measure, Period } from "./figures.ts";

export interface Speak {
  readonly t: TFunction;
  readonly locale: Locale;
  readonly language: Language;
}

/** How much was used: tokens, Kiro's credits, or both beside each other. */
export function amountWords({ t, locale, language }: Speak, { tokens, credits }: Figures): string {
  const told = [
    ...(tokens === null ? [] : [compact(tokens, locale)]),
    ...(credits === null
      ? []
      : [t("usage.credits", { count: credits, n: count(credits, locale) })]),
  ];
  return told.length === 0 ? t("usage.untold") : listed(told, language);
}

/** What was paid on the person's own keys, or why there is no figure. */
export function paidWords({ t, locale }: Speak, { paid, unpriced, onKeys }: Figures): string {
  if (!onKeys) return t("usage.noKey");
  if (paid === null) return unpriced > 0 ? t("usage.noPrice") : t("usage.untold");
  return unpriced > 0 ? t("usage.atLeast", { cost: dollars(paid, locale) }) : dollars(paid, locale);
}

/** A cost with the tokens it is for, which can be fewer than all that were used. */
export const costFor = ({ t, locale }: Speak, cost: number, tokens: number): string =>
  t("usage.costFor", {
    count: tokens,
    cost: dollars(cost, locale),
    tokens: compact(tokens, locale),
  });

export const measureWords = (speak: Speak, figures: Figures, measure: Measure): string =>
  measure === "tokens" ? amountWords(speak, figures) : paidWords(speak, figures);

/** The hour or the day of a column, as short as an axis needs. */
export const bucketWords = ({ from }: Bucket, days: Period, locale: Locale): string =>
  days === 1 ? clock(new Date(from), locale) : dayMonth(new Date(from), locale);

export function periodWords({ t, locale }: Pick<Speak, "t" | "locale">, days: Period): string {
  const words: Record<Period, string> = {
    1: t("usage.period.day", { n: count(24, locale) }),
    7: t("usage.period.week", { n: count(7, locale) }),
    30: t("usage.period.month", { n: count(30, locale) }),
    90: t("usage.period.quarter", { n: count(90, locale) }),
  };
  return words[days];
}

/** The kinds of tokens, each with what it means, in the order a turn uses them. */
export const kindWords = (
  t: TFunction,
): readonly { readonly kind: keyof Kinds; readonly name: string }[] => [
  { kind: "input", name: t("usage.kinds.input") },
  { kind: "cacheRead", name: t("usage.kinds.cacheRead") },
  { kind: "cacheWrite", name: t("usage.kinds.cacheWrite") },
  { kind: "thinking", name: t("usage.kinds.thinking") },
  { kind: "written", name: t("usage.kinds.written") },
];

/** What a price is for a million tokens read and written. */
export const priceWords = ({ t, locale }: Speak, { input, output }: UsagePrice): string =>
  t("usage.prices.is", { read: dollars(input, locale), written: dollars(output, locale) });

export const modelWords = (t: TFunction, model: string): string =>
  model === "" ? t("usage.unnamedModel") : model;

/** An account or setup the person added, as the page names it. */
export type Named = Pick<NamedSetup, "id" | "name">;

/** The account a row is of: one the person added by their name for it, else the provider. */
export function accountWords(
  t: TFunction,
  { provider, account }: Pick<UsageRow, "provider" | "account">,
  accounts: readonly Named[],
): string {
  const name = providerName(t, provider);
  if (account === null) return name;
  const known = accounts.find(({ id }) => id === account);
  return t("settings.providers.accountTitle", {
    provider: name,
    name: known?.name ?? t("usage.removedAccount"),
  });
}

/** What a row was used for: an application by its role and company, or the reading of the CVs. */
export function workWords(
  t: TFunction,
  { work, application }: Pick<UsageRow, "work" | "application">,
  worked: readonly WorkedOn[],
): string {
  if (work === "cv") return t("usage.readingCvs");
  if (application === null) return t("usage.deletedApplications");
  const { company, role } = worked.find(({ id }) => id === application) ?? {};
  if (company && role) return t("usage.roleAt", { role, company });
  return role || company || t("usage.unnamedApplication");
}
