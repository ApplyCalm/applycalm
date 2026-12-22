// When a snoozed application may come back: tomorrow, in a week or on a day the person picks, each
// at the hour T3 Code's snoozes end.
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

/** The times on offer: tomorrow and a week from now first, then each other day in order. */
export function snoozeTimes(t: TFunction, now: Date, locale: Locale): SnoozeTime[] {
  const named = (days: number, label: string): SnoozeTime => {
    const at = morningAfter(now, days);
    return { until: at.toISOString(), label, day: dayMonth(at, locale) };
  };
  const days = Array.from({ length: DAYS }, (_, index) => index + 1).filter(
    (ahead) => ahead !== 1 && ahead !== 7,
  );
  return [
    named(1, t("record.snoozeTomorrow")),
    named(7, t("record.snoozeWeek")),
    ...days.map((ahead) => {
      const at = morningAfter(now, ahead);
      return { until: at.toISOString(), label: longDay(at, locale) };
    }),
  ];
}
