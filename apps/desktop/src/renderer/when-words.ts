// A moment ahead or behind in the words of a sentence: the time alone for today, the day's name
// within a week of it, and the date for any other day.
import type { TFunction } from "i18next";
import { clock, dayMonthLong, type Locale, weekday } from "./format.ts";

const DAY = 24 * 60 * 60 * 1000;

/** How many days lie between the days of `at` and `now`, over a change of season too. */
const daysBetween = (at: Date, now: Date): number =>
  Math.abs(
    Math.round((new Date(at).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / DAY),
  );

export interface WhenWords {
  /** As a sentence says it, such as "at 4:01 AM" and "Monday at 9:02 AM". */
  readonly when: string;
  /** As a button has room for it, which some languages say in fewer words. */
  readonly short: string;
  /** After a word such as "after": "4:01 AM" and "Monday at 9:02 AM". */
  readonly point: string;
  /** The time of a moment today, and the day alone of any other. */
  readonly until: string;
}

export function whenWords(t: TFunction, at: Date, now: Date, locale: Locale): WhenWords {
  // A line that ends at the hour would leave its AM or PM alone on the next one.
  const time = clock(at, locale).replaceAll(/\s/gu, "\u{a0}");
  const days = daysBetween(at, now);
  if (days === 0)
    return {
      when: t("when.today", { time }),
      short: t("when.todayShort", { time }),
      point: t("when.todayPoint", { time }),
      until: time,
    };
  if (days < 7) {
    const day = weekday(at, locale);
    return {
      when: t("when.week", { day, time }),
      short: t("when.weekShort", { day, time }),
      point: t("when.weekPoint", { day, time }),
      until: day,
    };
  }
  const day = dayMonthLong(at, locale);
  return {
    when: t("when.date", { day, time }),
    short: t("when.dateShort", { day, time }),
    point: t("when.datePoint", { day, time }),
    until: day,
  };
}
