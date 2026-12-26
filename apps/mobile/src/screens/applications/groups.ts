// The headings of Applications, by the day an application last changed in the phone's time zone.
import { dayNumber } from "../../ago.ts";

export type GroupOf =
  | { readonly kind: "today" | "week" }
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

/** The groups of `rows`, which come with the one changed last first. `firstDay` is the day a week
 * begins on, from 0 for Sunday. */
export function groupsOf<Row extends { readonly changedAt: string }>(
  rows: readonly Row[],
  now: number,
  firstDay: number,
): Group<Row>[] {
  const today = dayNumber(now);
  const intoWeek = (new Date(now).getDay() - firstDay + WEEK_DAYS) % WEEK_DAYS;
  const thisYear = new Date(now).getFullYear();
  const groups = new Map<string, { readonly of: GroupOf; readonly rows: Row[] }>();
  for (const row of rows) {
    const changed = new Date(row.changedAt);
    const day = dayNumber(changed.getTime());
    const [year, month] = [changed.getFullYear(), changed.getMonth() + 1];
    const of: GroupOf =
      day >= today
        ? { kind: "today" }
        : day >= today - intoWeek
          ? { kind: "week" }
          : { kind: "month", year, month, sameYear: year === thisYear };
    const key = of.kind === "month" ? `${year}-${month}` : of.kind;
    const group = groups.get(key) ?? { of, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}
