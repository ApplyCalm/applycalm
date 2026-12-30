// The days of follow-up reminders. A reminder keeps a day and no moment, so it stays on its day and
// comes due in the morning wherever the person is by then.
import { CalendarDay } from "@applycalm/core/calendar-day";
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

/** The hour a reminder comes due, the one a snooze ends at. */
const HOUR = 9;

/** The moment the reminder of `day` comes due, on the person's own clock. */
export function dueAt(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date, HOUR);
}

export const isDue = (day: string, now: Date): boolean => dueAt(day) <= now;

/** The day `days` days after today, on the person's own calendar. */
export function dayAfter(now: Date, days: number): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const parts = [day.getFullYear(), day.getMonth() + 1, day.getDate()];
  return parts.map((part) => String(part).padStart(2, "0")).join("-");
}

/**
 * The reminder's day the person chose, or null to remove the reminder. For one not sent yet, `usual`
 * takes the days in Settings in place of those an agent planned, and `planned` goes back to these
 * (agent-plans.ts).
 */
export const FollowUpInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  day: Schema.NullOr(Schema.Union([CalendarDay, Schema.Literals(["usual", "planned"])])),
});
export type FollowUpInput = typeof FollowUpInputSchema.Type;

export const FOLLOW_UP_CHANNELS = {
  set: "applications:follow-up",
  open: "applications:open-follow-ups",
} as const;

/** The reminders' part of what the preload script gives the page. */
export interface FollowUpBridge {
  /** Sets the day of an application's follow-up reminder, or removes the reminder when null. */
  readonly setFollowUp: (input: FollowUpInput) => Promise<void>;
  /** Calls `listener` with the application of a pressed notification, or null for several. */
  readonly onOpenFollowUps: (listener: (application: string | null) => void) => () => void;
}
