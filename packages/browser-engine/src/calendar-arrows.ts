// Turns a calendar to a month by its arrows, as long as each turn brings it nearer (calendar.ts). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { AskedDay } from "./calendar-date.ts";
import type { YearAndMonth } from "./calendar-title.ts";
import type { Way } from "./calendar-words.ts";

// Ten years of months, which take less time than an agent's tool call may last (job-tools.ts).
const MOST_PRESSES = 120;
const PRESSES_MS = 60_000;

/** A month a calendar shows, by its title and its days. */
export interface Month extends YearAndMonth {
  readonly days: number;
  /** The column of the week its 1st stands in, or null where that can't be read. */
  readonly column: number | null;
}

/**
 * How far `shown` is from the month of `asked`, below 0 when it is past it. Some calendars have a
 * thirteenth month, so this grows with the months between and is no count of them.
 */
export const monthsTo = (asked: AskedDay, shown: YearAndMonth): number =>
  (asked.year - shown.year) * 13 + asked.month - shown.month;

/** Whether `one` and `other` are the same month with the same days. */
export const isSame = (one: Month, other: Month): boolean =>
  monthsTo({ ...one, day: 1 }, other) === 0 &&
  one.days === other.days &&
  one.column === other.column;

/**
 * Whether `now` is the month `was` turns to `way`, with the days of that month. In every calendar the
 * weeks go on from one month to the next, so the 1st of the later one stands where the days of the
 * earlier one end. That tells nothing after 28 days, and no calendar has two such months in a row.
 */
export function isNext(was: Month, now: Month, way: Way): boolean {
  const [one, next] = way === "next" ? [was, now] : [now, was];
  const isAfter =
    next.year === one.year
      ? next.month === one.month + 1
      : next.year === one.year + 1 && next.month === 1 && one.month >= 12;
  if (!isAfter || one.column === null || next.column === null) return false;
  if (one.days === 28 && next.days === 28) return false;
  return next.column === (one.column + one.days) % 7;
}

/** Whether the month of `asked` is too far from `shown` for the presses there are. */
const isTooFar = (asked: AskedDay, shown: YearAndMonth): boolean =>
  Math.abs((asked.year - shown.year) * 12 + asked.month - shown.month) > MOST_PRESSES;

/** One turn of the calendar that shows `shown`, which asks `mayPress` before each press it makes. */
type Turn = (shown: Month, way: Way, mayPress: () => boolean) => Promise<Month | undefined>;

/**
 * Turns the calendar that shows `opened` to the month of `asked`, and gives the month `there`. One too
 * far away gets no press at all. A calendar that stands still, goes away from the month or past it
 * gives nothing, and one for which the presses or the time ran out the month it `reached`.
 */
export async function turnTo(
  asked: AskedDay,
  opened: Month,
  turn: Turn,
): Promise<{ readonly there?: Month; readonly reached?: Month }> {
  if (isTooFar(asked, opened)) return {};
  const deadline = Date.now() + PRESSES_MS;
  let presses = 0;
  let isOver = false;
  const mayPress = () => {
    isOver ||= presses >= MOST_PRESSES || Date.now() >= deadline;
    if (!isOver) presses += 1;
    return !isOver;
  };
  let shown = opened;
  for (let left = monthsTo(asked, shown); left !== 0; left = monthsTo(asked, shown)) {
    const next = await turn(shown, left > 0 ? "next" : "previous", mayPress);
    if (next === undefined) return isOver ? { reached: shown } : {};
    const now = monthsTo(asked, next);
    if (Math.abs(now) >= Math.abs(left) || now * left < 0) return {};
    shown = next;
  }
  return { there: shown };
}
