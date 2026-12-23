// When a snoozed application may come back: each of the next days in order, at the hour T3 Code's
// snoozes end, with tomorrow and a week from now named.
import type { TFunction } from "i18next";

import { clock, dayMonth, type Locale, longDay } from "../format.ts";

const HOUR = 9;
/** The days ahead the list offers, one of each. */
const DAYS = 60;

export interface SnoozeTime {
  /** The moment it comes back, as the bridge takes it. */
  readonly until: string;
  readonly label: string;
  /** The day the first two names stand for. */
  readonly day?: string;
}

/** The morning `days` days after today, on the person's own clock through a change of season. */
export const morningAfter = (now: Date, days: number): Date =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, HOUR);

/** The heading over the times, which names the hour once for all of them. */
export const snoozeHeading = (t: TFunction, now: Date, locale: Locale): string =>
  t("record.snoozeAt", { time: clock(morningAfter(now, 1), locale) });

/** The times on offer, in the order of their dates. */
export function snoozeTimes(t: TFunction, now: Date, locale: Locale): SnoozeTime[] {
  const names = new Map([
    [1, t("record.snoozeTomorrow")],
    [7, t("record.snoozeWeek")],
  ]);
  return Array.from({ length: DAYS }, (_, index) => {
    const at = morningAfter(now, index + 1);
    const until = at.toISOString();
    const name = names.get(index + 1);
    return name === undefined
      ? { until, label: longDay(at, locale) }
      : { until, label: name, day: dayMonth(at, locale) };
  });
}
