// How long ago something was, both times by the computer's clock (phone-side/phone-link.ts in packages/core).
import type { TFunction } from "i18next";
import type { Language } from "./languages.ts";
import { LOCALE } from "./when.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK_DAYS = 7;

export type Ago =
  | { readonly kind: "now" }
  | { readonly kind: "minutes" | "hours"; readonly count: number }
  /** As many days as the calendar counts here, fewer than a week. */
  | { readonly kind: "days"; readonly count: number; readonly at: number }
  | { readonly kind: "date"; readonly at: number; readonly sameYear: boolean };

/** The day of `time` in the phone's time zone, counted without the hours that a zone skips. */
export function dayNumber(time: number): number {
  const date = new Date(time);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

/** A time later than `now` counts as now, so no row ever waits for less than nothing. */
export function agoOf(at: number, now: number): Ago {
  const past = now - at;
  if (past < MINUTE) return { kind: "now" };
  if (past < HOUR) return { kind: "minutes", count: Math.floor(past / MINUTE) };
  const count = dayNumber(now) - dayNumber(at);
  // The day the clocks go back has 25 hours.
  if (past < DAY || count === 0) return { kind: "hours", count: Math.floor(past / HOUR) };
  if (count < WEEK_DAYS) return { kind: "days", count, at };
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return { kind: "date", at, sameYear };
}

type Day = Extract<Ago, { readonly kind: "date" }>;
const dateOf = ({ at, sameYear }: Day, language: Language, month: "short" | "long") =>
  new Intl.DateTimeFormat(LOCALE[language], {
    day: "numeric",
    month,
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(at);

/** How many days ago `moment` was by the calendar here, and its date, which few rows show. */
export function dayOf(moment: string, now: number, language: Language) {
  const at = Date.parse(moment);
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  const date = () => dateOf({ kind: "date", at, sameYear }, language, "long");
  return { days: dayNumber(now) - dayNumber(at), date };
}

/** Arabic has no shorter weekday that every phone writes the same. */
const WEEKDAY = { en: "short", ar: "long" } as const;

/** As short as the end of a row needs: Now, 4 min, 1 h, Tue, Dec 18. */
export function agoShort(t: TFunction, ago: Ago, language: Language): string {
  if (ago.kind === "now") return t("time.now");
  if (ago.kind === "date") return dateOf(ago, language, "short");
  if (ago.kind === "days")
    return new Intl.DateTimeFormat(LOCALE[language], { weekday: WEEKDAY[language] }).format(ago.at);
  const { count: number } = ago;
  return ago.kind === "minutes" ? t("time.minutes", { number }) : t("time.hours", { number });
}

/** How long something has waited, as a screen reader says it. */
export function waitingWords(t: TFunction, ago: Ago, language: Language): string {
  if (ago.kind === "now") return t("time.waitingNow");
  if (ago.kind === "date") return t("time.waitingSince", { date: dateOf(ago, language, "long") });
  const { count } = ago;
  if (ago.kind === "minutes") return t("time.waitingMinutes", { count });
  if (ago.kind === "hours") return t("time.waitingHours", { count });
  return t("time.waitingDays", { count });
}

/** How long ago something last changed, as a screen reader says it. */
export function changedWords(t: TFunction, ago: Ago, language: Language): string {
  if (ago.kind === "now") return t("time.changedNow");
  if (ago.kind === "date") return t("time.changedOn", { date: dateOf(ago, language, "long") });
  const { count } = ago;
  if (ago.kind === "minutes") return t("time.changedMinutes", { count });
  if (ago.kind === "hours") return t("time.changedHours", { count });
  return t("time.changedDays", { count });
}
