// The week a goal is for, and what was sent in it (DESIGN.md, A goal for the week).
import type { Locale } from "../format.ts";

const DAYS = 7;

/** When the week of `now` began, at its first day in the calendar of the person's language. */
export function weekStart(now: Date, locale: Locale): Date {
  // The calendar counts Sunday as 7, and a date as 0.
  const first = new Intl.Locale(locale).getWeekInfo().firstDay % DAYS;
  const since = (now.getDay() - first + DAYS) % DAYS;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - since);
}

/** How many of the times in `sent` came since then. */
export const sentSince = (sent: readonly string[], start: Date): number =>
  sent.filter((at) => Date.parse(at) >= start.getTime()).length;
