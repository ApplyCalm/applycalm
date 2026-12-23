// A day of the calendar, for the pages and the database alike.
import { Schema } from "effect";

/** Whether `text` is a day of the calendar, as 2026-12-31. No time and no zone belong to it. */
const isDay = (text: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = new Date(`${text}T00:00:00.000Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
};

/** A day of the calendar the person reads at home, whatever time zone they are in by then. */
export const CalendarDay = Schema.String.check(Schema.makeFilter(isDay));
