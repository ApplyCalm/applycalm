// Turns a calendar to a month by its arrows, one press at a time, as long as each brings it nearer
// (calendar.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { AskedDay } from "./calendar-date.ts";
import type { Way, YearAndMonth } from "./calendar-title.ts";

// Ten years of months, which take less time than an agent's tool call may last (job-tools.ts).
const MOST_TURNS = 120;
const TURNS_MS = 60_000;

/**
 * How far `shown` is from the month of `asked`, below 0 when it is past it. Some calendars have a
 * thirteenth month, so this grows with the months between and is no count of them.
 */
export const monthsTo = (asked: AskedDay, shown: YearAndMonth): number =>
  (asked.year - shown.year) * 13 + asked.month - shown.month;

/**
 * Turns the calendar that shows `opened` to the month of `asked`, and gives what it shows there.
 * `turn` presses the arrow one way and gives the month the page shows after it. Nothing is given by a
 * calendar that stands still, goes away from the month or past it, or takes too long.
 */
export async function turnTo<C extends YearAndMonth>(
  asked: AskedDay,
  opened: C,
  turn: (shown: C, way: Way) => Promise<C | undefined>,
): Promise<C | undefined> {
  const deadline = Date.now() + TURNS_MS;
  let shown = opened;
  let left = monthsTo(asked, shown);
  for (let turns = 0; left !== 0; turns += 1) {
    if (turns >= MOST_TURNS || Date.now() >= deadline) return undefined;
    const next = await turn(shown, left > 0 ? "next" : "previous");
    if (next === undefined) return undefined;
    const now = monthsTo(asked, next);
    if (Math.abs(now) >= Math.abs(left) || now * left < 0) return undefined;
    [shown, left] = [next, now];
  }
  return shown;
}
