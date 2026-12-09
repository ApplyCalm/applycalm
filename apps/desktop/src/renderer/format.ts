// Dates, times, durations and money in the language's own form (DESIGN.md, Type).
import { directionOf, type Language } from "../shared/settings.ts";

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

function unit(value: number, name: "minute" | "hour" | "day", language: Language): string {
  return new Intl.NumberFormat(language, {
    style: "unit",
    unit: name,
    unitDisplay: "narrow",
  }).format(value);
}

/** When something last changed, as short as a list row needs: 2m, 2h, Mon, or Nov 17. */
export function sinceShort(then: Date, now: Date, language: Language): string {
  const ago = now.getTime() - then.getTime();
  if (ago < HOUR) return unit(Math.floor(ago / MINUTE), "minute", language);
  if (sameDay(then, now)) return unit(Math.floor(ago / HOUR), "hour", language);
  if (ago < WEEK) return new Intl.DateTimeFormat(language, { weekday: "short" }).format(then);
  return dayMonth(then, language);
}

/** The length of one count of the time since `ago`: a minute, an hour or a day. */
const elapsedStep = (ago: number) => (ago < HOUR ? MINUTE : ago < DAY ? HOUR : DAY);

/**
 * How long ago a check was made, counted as T3 Code counts it: 5m, 2h or 3d, and null under a
 * minute, where the words say "just now". A check dated after now reads as just made.
 */
export function elapsedShort(then: Date, now: Date, language: Language): string | null {
  const ago = Math.max(0, now.getTime() - then.getTime());
  if (ago < MINUTE) return null;
  const step = elapsedStep(ago);
  const name = step === MINUTE ? "minute" : step === HOUR ? "hour" : "day";
  return unit(Math.floor(ago / step), name, language);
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

export function dayMonth(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "short" }).format(date);
}

export function clock(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }).format(date);
}

export function duration(seconds: number, language: Language): string {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return new Intl.DurationFormat(language, {
    style: "short",
    secondsDisplay: minutes === 0 && remaining === 0 ? "always" : "auto",
  }).format({ minutes, seconds: remaining });
}

export function count(value: number, language: Language): string {
  return new Intl.NumberFormat(language).format(value);
}

/** A right-to-left line turns a symbol such as UK£ round, so there the currency is named in words. */
export function moneyRange(money: Money, language: Language): string {
  const format = new Intl.NumberFormat(language, {
    style: "currency",
    currency: money.currency,
    currencyDisplay: directionOf(language) === "rtl" ? "name" : "symbol",
    maximumFractionDigits: 0,
  });
  return format.formatRange(money.low, money.high);
}

/** A year, such as 2022, with no group separator. */
export function year(value: number, language: Language): string {
  return new Intl.NumberFormat(language, { useGrouping: false }).format(value);
}

/** A file's size, such as "184 kB", in the language's own form. */
export function megabytes(value: number, language: Language): string {
  return new Intl.NumberFormat(language, { style: "unit", unit: "megabyte" }).format(value);
}

export function kilobytes(value: number, language: Language): string {
  return new Intl.NumberFormat(language, { style: "unit", unit: "kilobyte" }).format(value);
}

/** Names joined as the language joins a list, such as "A, B and C". */
export function listed(names: readonly string[], language: Language): string {
  return new Intl.ListFormat(language, { type: "conjunction" }).format(names);
}
