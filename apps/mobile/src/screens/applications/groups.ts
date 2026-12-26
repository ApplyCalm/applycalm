// The headings of Applications, by the day an application last changed in the phone's time zone.
import { dayNumber } from "../../ago.ts";

export type GroupOf =
  /** `thisMonth` is what of it came before this week and before yesterday. */
  | { readonly kind: "today" | "yesterday" | "week" | "thisMonth" }
  | {
      readonly kind: "month";
      readonly year: number;
      /** From 1. */
      readonly month: number;
      readonly sameYear: boolean;
    };

interface Group<Row> {
  readonly of: GroupOf;
  readonly rows: readonly Row[];
}

const WEEK_DAYS = 7;

function groupOf(changed: Date, now: Date, firstDay: number): GroupOf {
  const [day, today] = [dayNumber(changed.getTime()), dayNumber(now.getTime())];
  const intoWeek = (now.getDay() - firstDay + WEEK_DAYS) % WEEK_DAYS;
  if (day >= today) return { kind: "today" };
  if (day === today - 1) return { kind: "yesterday" };
  if (day >= today - intoWeek) return { kind: "week" };
  const [year, month] = [changed.getFullYear(), changed.getMonth() + 1];
  const sameYear = year === now.getFullYear();
  if (sameYear && month === now.getMonth() + 1) return { kind: "thisMonth" };
  return { kind: "month", year, month, sameYear };
}

/** The groups of `rows`, which come with the one changed last first. `firstDay` is the day a week
 * begins on, from 0 for Sunday. */
export function groupsOf<Row extends { readonly changedAt: string }>(
  rows: readonly Row[],
  now: number,
  firstDay: number,
): Group<Row>[] {
  const groups = new Map<string, { readonly of: GroupOf; readonly rows: Row[] }>();
  for (const row of rows) {
    const of = groupOf(new Date(row.changedAt), new Date(now), firstDay);
    const key = of.kind === "month" ? `${of.year}-${of.month}` : of.kind;
    const group = groups.get(key) ?? { of, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}
