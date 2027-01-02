// Turns a calendar to a month by its arrows, as long as each turn brings it nearer (calendar.ts). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { AskedDay } from "./calendar-date.ts";
import type { YearAndMonth } from "./calendar-title.ts";
import type { Way } from "./calendar-words.ts";

// Ten years of months, which take less time than an agent's tool call may last (job-tools.ts).
const MOST_PRESSES = 120;
const PRESSES_MS = 60_000;

/**
 * How far `shown` is from the month of `asked`, below 0 when it is past it. Some calendars have a
 * thirteenth month, so this grows with the months between and is no count of them.
 */
export const monthsTo = (asked: AskedDay, shown: YearAndMonth): number =>
  (asked.year - shown.year) * 13 + asked.month - shown.month;

/** Whether the month of `asked` is too far from `shown` for the presses there are. */
const isTooFar = (asked: AskedDay, shown: YearAndMonth): boolean =>
  Math.abs((asked.year - shown.year) * 12 + asked.month - shown.month) > MOST_PRESSES;

/** One turn of the calendar that shows `shown`, which asks `mayPress` before each press it makes. */
type Turn<C> = (shown: C, way: Way, mayPress: () => boolean) => Promise<C | undefined>;

/**
 * Turns the calendar that shows `opened` to the month of `asked`, and gives what it shows there. A
 * month too far away gets no press at all. Nothing is given by a calendar that stands still, goes away
 * from the month or past it, or needs too many presses or too long.
 */
export async function turnTo<C extends YearAndMonth>(
  asked: AskedDay,
  opened: C,
  turn: Turn<C>,
): Promise<C | undefined> {
  if (isTooFar(asked, opened)) return undefined;
  const deadline = Date.now() + PRESSES_MS;
  let presses = 0;
  const mayPress = () => {
    presses += 1;
    return presses <= MOST_PRESSES && Date.now() < deadline;
  };
  let shown = opened;
  for (let left = monthsTo(asked, shown); left !== 0; left = monthsTo(asked, shown)) {
    const next = await turn(shown, left > 0 ? "next" : "previous", mayPress);
    if (next === undefined) return undefined;
    const now = monthsTo(asked, next);
    if (Math.abs(now) >= Math.abs(left) || now * left < 0) return undefined;
    shown = next;
  }
  return shown;
}
