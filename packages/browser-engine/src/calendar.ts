// Picks a day in the calendar a page opens for a read-only box (open-box.ts), as a person would: its
// year, its month, then the day. It acts only on parts that showed with that box, and only on one
// month of days beside one year and one month, in lists that hold them or in a title between arrows
// that turn it (calendar-turning.ts). What the page sends meanwhile waits for the person
// (held-step.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { agentUses } from "./box-owner.ts";
import { isNext, isSame, type Month, monthsTo, turnTo } from "./calendar-arrows.ts";
import {
  askedDay,
  type AskedDay,
  type CalendarField,
  heldIn,
  holdsNumber,
  monthIn,
  monthValue,
  numberOf,
  showsDay,
  yearAndMonth,
} from "./calendar-date.ts";
import { fieldsAround, letGo, type Numbers, numbersOnPage } from "./calendar-page.ts";
import { type Near, pressPart, readerOnPage } from "./calendar-parts.ts";
import type { YearAndMonth } from "./calendar-title.ts";
import { arrowOn, type Days, type Keep, type Turning, turningOf } from "./calendar-turning.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { allHeard, heldChange, heldPress } from "./held-step.ts";
import { personsNow, pressOver, withNoDialog } from "./step.ts";
import { kitOnPage } from "./written.ts";

// How long the page may take to draw its calendar, or to show the day in the box.
const SHOWS_MS = 1500;
const POLL_MS = 40;

/** The tab a day is picked in, and how the act goes. */
export interface Working extends Pick<WaitState, "ended" | "stillAtWork"> {
  readonly page: WebContents;
  /** Whether the page sent something since its box was reached, which waits for the person. */
  readonly sent: () => boolean;
}

/** How an act goes that asks the guard for its box again before each press. */
interface Judged extends Working {
  /** Whether the agent may still fill the box, by what the page shows now. */
  readonly allows: () => Promise<boolean>;
}

/** The day asked for in a box, and what its page showed before the box had the focus. */
interface Asked {
  readonly day: AskedDay;
  readonly before: JSHandle<Numbers>;
}

/**
 * `other`: the box shows another answer than it did, and not the day asked for. `stopped`: what the
 * box asks by now stops the act. When nothing was picked, `shownYear` is the year a calendar opened
 * at, which tells how its page counts the years, and `reached` the month it was turned to when the
 * presses or the time for it ran out.
 */
export type DayPicked<R> =
  | "picked"
  | "other"
  | { readonly stopped: R }
  | { readonly shownYear?: number; readonly reached?: YearAndMonth };

/** A list or a box of the calendar, on its page and as it was read. */
interface Part {
  readonly on: ElementHandle;
  readonly read: CalendarField;
}

/** One whose year and month stand in lists or boxes. */
interface Listed extends Days {
  readonly year: Part;
  readonly month: Part;
}

type Calendar = Listed | Turning;
const turns = (calendar: Calendar): calendar is Turning => "near" in calendar;

/** Runs `use` with a way to keep handles, and lets go of them all after it. */
async function withHandles<A>(use: (keep: Keep) => Promise<A>): Promise<A> {
  const kept: JSHandle[] = [];
  try {
    return await use((handle) => {
      kept.push(handle);
      return handle;
    });
  } finally {
    // A page that is gone took them with it.
    await Promise.allSettled(kept.map((handle) => handle.dispose()));
  }
}

/** What the functions that read a calendar share in the page of `on` (calendar-parts.ts). */
export const readerOf = async (on: ElementHandle, keep: Keep) =>
  keep(await on.evaluateHandle(readerOnPage, keep(await on.evaluateHandle(kitOnPage))));

/** The calendar the page shows, when it shows one alone. */
async function calendarNow(
  box: ElementHandle,
  before: Asked["before"],
  keep: Keep,
): Promise<Calendar | undefined> {
  const kit = keep(await box.evaluateHandle(kitOnPage));
  const reader = keep(await box.evaluateHandle(readerOnPage, kit));
  const numbers = keep(await box.evaluateHandle(numbersOnPage, { reader, before }));
  const month = monthIn(await numbers.evaluate(({ words }) => [...words]));
  if (month === undefined) return undefined;
  const { at, days } = month;
  const fields = keep(await box.evaluateHandle(fieldsAround, { kit, numbers, at, days }));
  const { read, theirs } = await fields.evaluate((found) => ({
    read: found.read.map((one) => ({ ...one })),
    theirs: found.theirs === true,
  }));
  if (theirs) return undefined;
  const cell = async (day: number) => {
    if (day > days) return null;
    const on = keep(await numbers.evaluateHandle((all, one) => all.cells[one], at + day - 1));
    const word = await numbers.evaluate((all, one) => all.words[one] ?? "", at + day - 1);
    const element = on.asElement();
    return element && { on: element, word };
  };
  const places = yearAndMonth(read);
  if (places === undefined) {
    const on = { reader, numbers, at, days };
    const turning = await turningOf({ box, on, fields, before }, keep);
    return turning && { ...turning, cell };
  }
  const part = async (place: number): Promise<Part | undefined> => {
    const on = keep(await fields.evaluateHandle((found, one) => found.fields[one], place));
    const [element, known] = [on.asElement(), read[place]];
    return element === null || known === undefined ? undefined : { on: element, read: known };
  };
  const [year, list] = [await part(places.year), await part(places.month)];
  if (year === undefined || list === undefined) return undefined;
  return { year, month: list, cell };
}

/** Polls `read` until it gives something, or time is up. */
async function until<A>(
  read: () => Promise<A | undefined>,
  { ended, stillAtWork }: Working,
): Promise<A | undefined> {
  const deadline = Date.now() + SHOWS_MS;
  for (;;) {
    const found = await read();
    stillAtWork();
    if (found !== undefined || Date.now() >= deadline) return found;
    await waitNodeSlice(POLL_MS, ended);
  }
}

/** Sets a year or a month as a person does, by its list or by typing and letting a key go. */
async function set({ on, read }: Part, value: string, { page, ended }: Working): Promise<void> {
  const wait = { timeout: SHOWS_MS, signal: ended };
  if (read.options !== undefined) await on.selectOption({ value }, wait);
  else {
    await on.fill(value, wait);
    // A page that heard the text may have drawn its calendar anew, with another box for the year.
    if (await on.evaluate((node) => node.isConnected)) await on.press("End", wait);
  }
  agentUses(page);
}

/** The value that sets `asked` in the list or box of a year, when it can be set there. */
function yearValue({ options }: CalendarField, asked: string): string | undefined {
  if (options === undefined) return asked;
  const listed = options.find((one) => holdsNumber(one, asked));
  return listed?.off === true ? undefined : listed?.value;
}

/** Whether `calendar` shows the month of `day`. */
const opensAt = (calendar: Calendar, day: AskedDay): boolean =>
  turns(calendar)
    ? monthsTo(day, calendar) === 0
    : holdsNumber(calendar.year.read, String(day.year)) &&
      holdsNumber(calendar.month.read, monthValue(calendar.month.read, day.month) ?? "");

/** What has to hold as a part is pressed (calendar-parts.ts), on its page. */
interface Proven {
  readonly on: ElementHandle;
  readonly proof: {
    readonly near?: JSHandle<Near>;
    readonly day?: string;
    readonly lists?: readonly { on: ElementHandle; value: string; words: string }[];
  };
}

/** Presses a part as `pressPart` does, once `stamp` held its page, and gives whether it did. */
const pressed = (
  { on, proof }: Proven,
  button: boolean,
  working: Working,
  stamp: () => boolean = () => true,
): Promise<boolean> =>
  withHandles(async (keep) => {
    const reader = await readerOf(on, keep);
    return withNoDialog(on, async () => {
      working.stillAtWork();
      if (!stamp() || !(await on.evaluate(pressPart, { reader, button, proof }))) return false;
      agentUses(working.page);
      return true;
    });
  });

/** What one try at a part presses, and what the calendar was when the first try did. */
interface Tries {
  readonly button: boolean;
  readonly first: { state?: string };
}

/**
 * Presses in the calendar of `box` the part that `find` proves in it, while it shows `month` and all of
 * it is a calendar's. Each try reads and proves it anew. The second one, by the mouse's button, is
 * made only while the calendar is as the first try found it.
 */
const pressIn =
  (
    box: ElementHandle,
    before: Asked["before"],
    month: Month,
    find: (
      shows: Turning,
      near: JSHandle<Near>,
      keep: Keep,
    ) => Promise<{ readonly on: ElementHandle; readonly day?: string } | null>,
  ) =>
  async ({ button, first }: Tries, working: Working, stamp: () => boolean): Promise<boolean> =>
    withHandles(async (keep) => {
      const shows = await calendarNow(box, before, keep);
      if (shows === undefined || !turns(shows) || !isSame(month, shows)) return false;
      const near = await shows.near();
      const part = near && (await find(shows, near, keep));
      if (near === undefined || !part) return false;
      const state = await near.evaluate((read) => read.state);
      if (first.state !== undefined && first.state !== state) return false;
      first.state = state;
      const { on, ...day } = part;
      return pressed({ on, proof: { near, ...day } }, button, working, stamp);
    });

/** Turns `opened` by its arrows to the month of the day asked for (calendar-arrows.ts). */
function turnedTo(
  box: ElementHandle,
  opened: Turning,
  { day, before }: Asked,
  working: Judged,
): ReturnType<typeof turnTo> {
  // Some pages hear a click and others the mouse's button. The one that turned it last goes first, as
  // a turn that comes late may be the other's.
  let ways = [false, true];
  return turnTo(day, opened, async (was, way, mayPress) => {
    const press = pressIn(box, before, was, async (_, near, keep) => {
      const on = await arrowOn(near, way, keep);
      return on && { on };
    });
    const first = {};
    for (const button of was.column === null ? [] : ways) {
      if (!mayPress() || !(await working.allows())) return undefined;
      const tried = (stamp: () => boolean) => press({ button, first }, working, stamp);
      // Nothing more is pressed once what the page sent for a turn waits.
      if (!(await heldPress(box, working, tried)) || working.sent()) return undefined;
      const next = () =>
        withHandles(async (keep) => {
          const shows = await calendarNow(box, before, keep);
          if (shows === undefined || !turns(shows) || !isNext(was, shows, way)) return undefined;
          const { year, month, days, column } = shows;
          return { year, month, days, column };
        });
      const now = await until(next, working);
      if (now !== undefined) {
        ways = [button, !button];
        return now;
      }
    }
    return undefined;
  });
}

/** Goes to the month of `asked` by the lists of `calendar`, and gives what it shows there. */
async function listedAt(
  box: ElementHandle,
  calendar: Listed,
  { day: asked, before }: Asked,
  { keep, working }: { readonly keep: Keep; readonly working: Working },
): Promise<Listed | undefined> {
  const now = () =>
    until(async () => {
      const shown = await calendarNow(box, before, keep);
      return shown === undefined || turns(shown) ? undefined : shown;
    }, working);
  const wanted = yearValue(calendar.year.read, String(asked.year));
  if (wanted === undefined) return undefined;
  if (!holdsNumber(calendar.year.read, wanted))
    await heldChange(box, working, () => set(calendar.year, wanted, working));
  // Most pages draw the whole calendar anew with each change.
  const month = (await now())?.month;
  const value = month && monthValue(month.read, asked.month);
  if (month === undefined || value === undefined) return undefined;
  if (!holdsNumber(month.read, value))
    await heldChange(box, working, () => set(month, value, working));
  const shown = await now();
  return shown !== undefined && opensAt(shown, asked) ? shown : undefined;
}

/** What a box held right before its day was pressed, and what it shows since, when that is another. */
interface Pressed {
  readonly held: string;
  readonly now: string | undefined;
}

/** What `box` shows once it holds another text than `held`, when it does. */
async function shownIn(
  box: ElementHandle,
  held: string,
  working: Working,
): Promise<string | undefined> {
  const changed = async () => {
    const value = await box.inputValue();
    return value === held ? undefined : value;
  };
  // The tab is the person's once the page sent something, and the day may stand in its box by then.
  return personsNow(working) ? changed() : until(changed, working);
}

/** Presses the day asked for in a calendar with lists that show its month, when it may. */
async function pressListed(
  box: ElementHandle,
  { day, before }: Asked,
  working: Judged,
): Promise<Pressed | undefined> {
  if (!(await working.allows())) return undefined;
  const held = await box.inputValue();
  const press = () =>
    withHandles(async (keep) => {
      const shows = await calendarNow(box, before, keep);
      if (shows === undefined || turns(shows) || !opensAt(shows, day)) return false;
      const cell = await shows.cell(day.day);
      if (cell === null) return false;
      const lists = [shows.year, shows.month].map(({ on, read }) => ({ on, ...heldIn(read) }));
      return pressed({ on: cell.on, proof: { day: cell.word, lists } }, false, working);
    });
  if (!(await heldChange(box, working, press))) return undefined;
  return { held, now: await shownIn(box, held, working) };
}

/** Presses the day asked for in a calendar that shows the month `there`, when it may. */
async function pressTurned(
  box: ElementHandle,
  there: Month,
  { day, before }: Asked,
  working: Judged,
): Promise<Pressed | undefined> {
  const press = pressIn(box, before, there, async (shows) => {
    const cell = await shows.cell(day.day);
    return cell && { on: cell.on, day: cell.word };
  });
  const first = {};
  let held = "";
  // Some calendars hear the mouse's button alone, which is tried only while the box did not change
  // for the click either.
  for (const button of [false, true]) {
    if (!(await working.allows())) return undefined;
    const done = await heldPress(box, working, async (stamp) => {
      const value = await box.inputValue();
      if (button && value !== held) return false;
      held = value;
      return press({ button, first }, working, stamp);
    });
    if (!done && !button) return undefined;
    const now = await shownIn(box, held, working);
    if (!done || now !== undefined || working.sent() || personsNow(working)) return { held, now };
  }
  return { held, now: undefined };
}

/** Picks the day in the calendar that opened with `box`, which has the focus. */
async function pickDay(
  box: ElementHandle,
  calendar: Calendar,
  asked: Asked,
  { keep, working }: { readonly keep: Keep; readonly working: Judged },
): Promise<"picked" | "other" | { readonly reached?: Month }> {
  const was = await box.inputValue();
  if (showsDay(was, asked.day) === "yes") return "picked";
  // A calendar opens at the month of the day its box holds.
  const opensThere = opensAt(calendar, asked.day);
  let done: Pressed | undefined;
  let reached: Month | undefined;
  if (turns(calendar)) {
    const turned = await turnedTo(box, calendar, asked, working);
    ({ reached } = turned);
    if (turned.there !== undefined) done = await pressTurned(box, turned.there, asked, working);
  } else {
    const there = await listedAt(box, calendar, asked, { keep, working });
    if (there !== undefined) done = await pressListed(box, asked, working);
  }
  const { held, now } = done ?? { held: await box.inputValue(), now: undefined };
  const says = showsDay(now ?? held, asked.day);
  if (now !== undefined) return says === "no" ? "other" : "picked";
  // Pressed again, a day that stood there changes nothing.
  const stands = says === "yes" || (opensThere && held === was && says !== "no");
  if (done !== undefined && stands) return "picked";
  // Some boxes change with the month alone, which is no day of the agent's.
  if (held !== was) return "other";
  return reached === undefined ? {} : { reached };
}

// What opened with the last box of a tab that was left with no day picked. A page may leave that
// calendar open, and the agent then types the day once more.
const leftOpen = new WeakMap<WebContents, JSHandle<Numbers>>();

/** What opened with `box` as it was left without a day, when it was the last box left so. */
async function openedBefore(
  box: ElementHandle,
  page: WebContents,
  keep: Keep,
): Promise<JSHandle<Numbers> | undefined> {
  const last = leftOpen.get(page);
  if (last === undefined) return undefined;
  leftOpen.delete(page);
  keep(last);
  // The handle of a page or a frame that is gone is of no box here.
  const same = await last.evaluate((was, one) => was.box === one, box).catch(() => false);
  return same ? last : undefined;
}

/** Whether `box` still shows the day `text` asks for. */
export async function holdsDay(box: ElementHandle, text: string): Promise<boolean> {
  const day = askedDay(text);
  return day !== undefined && showsDay(await box.inputValue(), day) !== "no";
}

/** A box, what the agent types in it, and what the guard says of it now, or nothing to go on. */
export interface Dated<R> {
  readonly text: string;
  readonly page: WebContents;
  readonly judge: () => Promise<R | undefined>;
}

/**
 * Runs `use`, which gives `box` the focus, with a way to pick the day `text` asks for in the
 * calendar that opens with it. The page may ask something else in the box by then, or as its calendar
 * turns, so `judge` is asked before anything in the calendar changes and before each press.
 */
export const withCalendar = <A, R>(
  box: ElementHandle,
  { text, page, judge }: Dated<R>,
  use: (pick: (working: Working) => Promise<DayPicked<R>>) => Promise<A>,
): Promise<A> =>
  withHandles(async (keep) => {
    const day = askedDay(text);
    const own = await openedBefore(box, page, keep);
    const shown = async (before: JSHandle<Numbers> | undefined) =>
      box.evaluateHandle(numbersOnPage, { reader: await readerOf(box, keep), before });
    const before = keep(await shown(own));
    return use(async (working) => {
      const read = () => calendarNow(box, before, keep);
      const calendar = await (day === undefined ? read() : until(read, working));
      if (calendar === undefined) return {};
      let stopped: R | undefined;
      const allows = async () => {
        stopped ??= await judge();
        working.stillAtWork();
        return stopped === undefined;
      };
      const judged = { ...working, allows };
      const came =
        day !== undefined && (await allows())
          ? await pickDay(box, calendar, { day, before }, { keep, working: judged })
          : {};
      if (turns(calendar) && !working.sent() && !personsNow(working)) {
        // What the page sends for the day it holds is an answer's from here on, once it has all that
        // the presses made it ask for. With none picked, their hold ends before the box is left.
        if (came === "picked") await allHeard(page, working);
        else await pressOver(page, working);
        if (came === "picked" && !working.sent() && !personsNow(working))
          await heldChange(box, working, async () => undefined);
      }
      if (came === "picked" || (came === "other" && stopped === undefined)) return came;
      working.stillAtWork();
      const opened = await shown(before);
      leftOpen.set(page, opened);
      // The year typed in has the focus, and a calendar that closes as it is left waits for that.
      const kit = keep(await box.evaluateHandle(kitOnPage));
      if (day !== undefined && stopped === undefined && !turns(calendar))
        await heldChange(box, working, () => box.evaluate(letGo, { kit, opened }));
      if (stopped !== undefined) return { stopped };
      const { reached } = came === "other" ? {} : came;
      const year = turns(calendar) ? calendar.year : numberOf(calendar.year.read.value);
      if (Number.isNaN(year)) return {};
      return reached === undefined
        ? { shownYear: year }
        : { shownYear: year, reached: { year: reached.year, month: reached.month } };
    });
  });
