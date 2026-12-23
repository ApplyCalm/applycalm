// What a follow-up reminder offers: each of the next days in order, as a snooze does, and the few
// days it waits when the person asks to be reminded later.
import type { TFunction } from "i18next";
import { dayAfter, dueAt, isDue } from "../../shared/follow-ups.ts";
import { clock, daysLong, type Locale } from "../format.ts";
import type { Listed } from "../preview/model.ts";
import { morningAfter, snoozeTimes } from "./snooze-times.ts";

const LATER_DAYS = 3;

interface FollowUpDay {
  /** The day as the bridge takes it. */
  readonly value: string;
  readonly label: string;
  /** The day the names Tomorrow and In a week stand for. */
  readonly note: string | undefined;
}

export const followUpDays = (t: TFunction, now: Date, locale: Locale): FollowUpDay[] =>
  snoozeTimes(t, now, locale).map(({ label, day }, index) => ({
    value: dayAfter(now, index + 1),
    label,
    note: day,
  }));

/** The heading over the days, which names the hour once for all of them. */
export const followUpHeading = (t: TFunction, now: Date, locale: Locale): string =>
  t("followUp.at", { time: clock(morningAfter(now, 1), locale) });

/** The words of the choice that puts a due reminder off. */
export const laterWords = (t: TFunction, locale: Locale): string =>
  t("followUp.later", { days: daysLong(LATER_DAYS, locale) });

/** The day a reminder put off at `now` comes. */
export const laterDay = (now: Date): string => dayAfter(now, LATER_DAYS);

/** The day of its reminder, on the person's own calendar. */
export const followUpDate = (day: string): Date => dueAt(day);

/** Whether the reminder of a sent application came due. */
export const followUpDue = ({ followUpOn }: Pick<Listed, "followUpOn">, now: Date): boolean =>
  followUpOn !== undefined && isDue(followUpOn, now);
