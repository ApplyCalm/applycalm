// A calendar that no lists turn, as its page draws it now: what its title says, its arrows, and
// whether its days are those of the month it names (calendar.ts). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import { monthsTo } from "./calendar-arrows.ts";
import type { Fields } from "./calendar-page.ts";
import {
  calendarAround,
  type DaysOn,
  firstColumn,
  type Near,
  readParts,
  yearChains,
} from "./calendar-parts.ts";
import { arrowIn } from "./calendar-proof.ts";
import { type Title, titleIn } from "./calendar-title.ts";
import type { Way } from "./calendar-words.ts";

/** Keeps a handle until the act or the turn it was made for ends. */
export type Keep = <H extends JSHandle>(handle: H) => H;

/** An arrow on its page, and its calendar as that was read. */
export interface Arrow {
  readonly on: ElementHandle;
  readonly near: JSHandle<Near>;
}

/** A day on its page, and the digits that page writes it in. */
export interface Cell {
  readonly on: ElementHandle;
  readonly word: string;
}

/** One month of days as the page draws it now. */
export interface Days {
  /** The part of the page that shows `day`, when the month has it. */
  readonly cell: (day: number) => Promise<Cell | null>;
}

/** One whose title says its year and its month. */
export interface Turning extends Title, Days {
  readonly days: number;
  /**
   * The day its weeks start with, from 0 for Sunday, as the weekday of its 1st tells it. It is the same
   * in each of its months, unless a title says another month than its days are.
   */
  readonly start: number | undefined;
  /** The one part that turns it `way`, when all that the page says proves that there is one. */
  readonly arrow: (way: Way) => Promise<Arrow | null>;
}

/** The month of days `on` that a page drew for `box`, and the lists and boxes around them. */
export interface Drawn {
  readonly box: ElementHandle;
  readonly on: {
    readonly [K in keyof DaysOn]: DaysOn[K] extends number ? number : JSHandle<DaysOn[K]>;
  };
  readonly fields: JSHandle<Fields>;
}

const WEEK = 7;

/** What the title over the days that `drawn` holds says of them, when one does. */
export async function turningOf(
  { box, on, fields }: Drawn,
  keep: Keep,
): Promise<Omit<Turning, "cell"> | undefined> {
  const { kit, numbers, at, days } = on;
  const chains = keep(await box.evaluateHandle(yearChains, { kit, numbers, at, days }));
  const said = await chains.evaluate((found) => found.said.map((chain) => [...chain]));
  const found = titleIn(said, days);
  if (found === undefined) return undefined;
  const { title, places } = found;
  const column = title.ours ? await numbers.evaluate(firstColumn, { kit, at }) : null;
  const first = new Date(Date.UTC(title.year, title.month - 1, 1)).getUTCDay();
  const start = column === null ? undefined : (first - column + WEEK) % WEEK;
  const arrow = async (way: Way): Promise<Arrow | null> => {
    const asked = { days: { kit, numbers, at, days }, fields, chains, places };
    const around = keep(await box.evaluateHandle(calendarAround, asked));
    const near = keep(await around.evaluateHandle(readParts, kit));
    const place = arrowIn(await near.evaluate((all) => all.read.map((one) => ({ ...one }))), way);
    if (place === undefined) return null;
    const part = keep(await near.evaluateHandle((all, one) => all.parts[one], place)).asElement();
    return part && { on: part, near };
  };
  return { ...title, days, start, arrow };
}

const isSame = (one: ElementHandle, other: ElementHandle): Promise<boolean> =>
  one.evaluate((node, before) => node === before, other);

/** Whether `one` and `other` show the same month of the same days. */
export const showsSame = (one: Turning, other: Turning): boolean =>
  monthsTo({ ...one, day: 1 }, other) === 0 && one.days === other.days && one.start === other.start;

/**
 * Whether the days `now` shows are those of the month its title names, after `was` turned. In our own
 * calendar their number and the weekday of the 1st tell that. In another the page has to have drawn
 * them anew, or to show the same as in the read `before`.
 */
export async function isSettled(
  now: Turning,
  was: Turning,
  before: Turning | undefined,
): Promise<boolean> {
  if (was.ours && !now.ours) return false;
  if (was.start !== undefined) return now.start === was.start;
  if (before !== undefined && showsSame(before, now)) return true;
  const [first, old] = [await now.cell(1), await was.cell(1)];
  return first !== null && old !== null && !(await isSame(first.on, old.on));
}

/** Whether the arrow `one` is the one `other` was. */
export const isSameArrow = ({ on }: Arrow, other: Arrow): Promise<boolean> => isSame(on, other.on);
