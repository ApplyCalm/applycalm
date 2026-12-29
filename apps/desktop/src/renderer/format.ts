// Dates, times, durations and money in the language's own form (DESIGN.md, Type).
import type { Choices } from "../shared/choices.ts";
import { type Digits, directionOf, type Language } from "../shared/settings.ts";

/** A language, with the clock the person chose and the digits, when it has a choice of them. */
export type Locale = Language | `${Language}-u-${string}`;

const CLOCKS = { language: [], "12": ["hc-h12"], "24": ["hc-h23"] } as const;

/** Whether the person may choose the digits: Arabic is written with 0123 and with ٠١٢٣. */
export const offersDigits = (language: Language): boolean => language === "ar";

export function localeOf(
  language: Language,
  digits: Digits,
  timeFormat: Choices["timeFormat"] = "language",
): Locale {
  const asked = [...CLOCKS[timeFormat], ...(offersDigits(language) ? [`nu-${digits}`] : [])];
  return asked.length === 0 ? language : `${language}-u-${asked.join("-")}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

export interface Money {
  readonly low: number;
  readonly high: number;
  readonly currency: string;
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

function unit(value: number, name: "minute" | "hour" | "day", locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: name,
    unitDisplay: "narrow",
  }).format(value);
}

/**
 * When something last changed, as short as a list row needs: 2m, 2h, Mon, or Nov 17. A change dated
 * after now, as where the computer's clock was set back, reads as just made.
 */
export function sinceShort(then: Date, now: Date, locale: Locale): string {
  const ago = Math.max(0, now.getTime() - then.getTime());
  if (ago < HOUR) return unit(Math.floor(ago / MINUTE), "minute", locale);
  if (sameDay(then, now)) return unit(Math.floor(ago / HOUR), "hour", locale);
  if (ago < WEEK) return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(then);
  return dayMonth(then, locale);
}

/** The length of one count of the time since `ago`: a minute, an hour or a day. */
const elapsedStep = (ago: number) => (ago < HOUR ? MINUTE : ago < DAY ? HOUR : DAY);

/**
 * How long ago a check was made, counted as T3 Code counts it: 5m, 2h or 3d, and null under a
 * minute, where the words say "just now". A check dated after now reads as just made.
 */
export function elapsedShort(then: Date, now: Date, locale: Locale): string | null {
  const ago = Math.max(0, now.getTime() - then.getTime());
  if (ago < MINUTE) return null;
  const step = elapsedStep(ago);
  const name = step === MINUTE ? "minute" : step === HOUR ? "hour" : "day";
  return unit(Math.floor(ago / step), name, locale);
}

/** The milliseconds until `elapsedShort` next gives another answer. */
export function untilElapsedChanges(then: Date, now: Date): number {
  const ago = Math.max(0, now.getTime() - then.getTime());
  const step = elapsedStep(ago);
  return (Math.floor(ago / step) + 1) * step - ago;
}

/**
 * When to read the time again for `elapsedShort`: when its answer changes, and within a minute at
 * most, since a timer's clock stops while the computer sleeps.
 */
export function nextElapsedRead(then: Date, now: Date): number {
  return Math.min(MINUTE, untilElapsedChanges(then, now));
}

/**
 * `text` the person wrote, set in a line of the app's own words, between Unicode's first-strong
 * isolate and its pop, so its direction neither takes nor changes the line's.
 */
export const isolated = (text: string): string => `\u2068${text}\u2069`;

export function dayMonth(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(date);
}

/** A month as the store keeps it, such as 2021-03, in words, or a year it keeps alone. */
export function monthYear(month: string, locale: Locale): string {
  if (!month.includes("-")) return year(Number(month), locale);
  const style = { month: "short", year: "numeric", timeZone: "UTC" } as const;
  return new Intl.DateTimeFormat(locale, style).format(new Date(`${month}-01T00:00:00Z`));
}

/** A day's name alone, such as Monday. */
export const weekday = (date: Date, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date);

/** A day by its date with the month in full, such as January 4. */
export const dayMonthLong = (date: Date, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(date);

/** When a snooze ends, as short as a list row needs: the time for today, the date for another day. */
export const snoozeEnd = (until: Date, now: Date, locale: Locale): string =>
  sameDay(until, now) ? clock(until, locale) : dayMonth(until, locale);

/** A day by its name and date, such as Friday, December 25. */
export function longDay(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

/** A number of days in words, such as "7 days". */
export function daysLong(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "day",
    unitDisplay: "long",
  }).format(value);
}

export function clock(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(date);
}

/** A day with its year and the time of day, as "Dec 22, 2026, 10:15 AM". */
export function dayAndClock(date: Date, locale: Locale): string {
  const style = { dateStyle: "medium", timeStyle: "short" } as const;
  return new Intl.DateTimeFormat(locale, style).format(date);
}

/** A day and its time to the second, as "Nov 24, 11:26:07 PM", with the year when it is not `now`'s. */
export function dayAndSecond(date: Date, now: Date, locale: Locale): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale, {
    ...(sameYear ? {} : { year: "numeric" }),
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

/** The time of day for a moment of today, and the day with it for any other. */
export const clockOrDay = (date: Date, now: Date, locale: Locale): string =>
  date.toDateString() === now.toDateString() ? clock(date, locale) : dayAndClock(date, locale);

export function duration(seconds: number, locale: Locale): string {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return new Intl.DurationFormat(locale, {
    style: "short",
    secondsDisplay: minutes === 0 && remaining === 0 ? "always" : "auto",
  }).format({ minutes, seconds: remaining });
}

/** A length of time in whole minutes, as "1 hour, 5 minutes". */
export function minutesLong(minutes: number, locale: Locale): string {
  return new Intl.DurationFormat(locale, { style: "long" }).format({
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
  });
}

export function count(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** A large count as short as a column needs, such as 1.2M. */
export function compact(value: number, locale: Locale): string {
  const style = { notation: "compact", maximumSignificantDigits: 3 } as const;
  return new Intl.NumberFormat(locale, style).format(value);
}

/** A cost in US dollars, with more places for one under a cent, so it never reads as nothing. */
export function dollars(value: number, locale: Locale): string {
  const small = value > 0 && value < 0.01;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: directionOf(locale) === "rtl" ? "name" : "symbol",
    ...(small ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 }),
  }).format(value);
}

/** A right-to-left line turns a symbol such as UK£ round, so there the currency is named in words. */
const moneyFormat = (currency: string, locale: Locale) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: directionOf(locale) === "rtl" ? "name" : "symbol",
    maximumFractionDigits: 0,
  });

/** One amount of money, such as the lowest salary the person wants. */
export const money = (amount: number, currency: string, locale: Locale): string =>
  moneyFormat(currency, locale).format(amount);

/** Two amounts, or one where both ends are the same, which Intl would mark as about right. */
export const moneyRange = ({ low, high, currency }: Money, locale: Locale): string =>
  low === high
    ? money(low, currency, locale)
    : moneyFormat(currency, locale).formatRange(low, high);

/** A year or a page's number, such as 2022, with no group separator. */
export function year(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { useGrouping: false }).format(value);
}

/** A year as a form's field shows it, in the four digits the form asks for. */
export function yearTyped(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: 4 }).format(
    value,
  );
}

/** A share of a whole, such as "125%". */
export function percent(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: "percent" }).format(value);
}

/** A file's size, such as "184 kB", in the language's own form. */
export function megabytes(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: "unit", unit: "megabyte" }).format(value);
}

export function kilobytes(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: "unit", unit: "kilobyte" }).format(value);
}

/** Names of which any will do, such as "Berlin, Leipzig or remote work". */
export function either(names: readonly string[], language: Language): string {
  return new Intl.ListFormat(language, { type: "disjunction" }).format(names);
}

/** Names joined as the language joins a list, such as "A, B and C". */
export function listed(names: readonly string[], language: Language): string {
  return new Intl.ListFormat(language, { type: "conjunction" }).format(names);
}
