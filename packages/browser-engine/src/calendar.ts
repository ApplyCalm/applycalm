// Picks a day in the calendar a page opens for a read-only box (open-box.ts), as a person would: its
// year, its month, then the day. It acts only on parts that showed with that box, and only on one
// month of days beside one year and one month, in lists that hold them or in a title between arrows
// that turn it (calendar-arrows.ts). What the page sends meanwhile waits for the person
// (held-step.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { agentUses } from "./box-owner.ts";
import { monthsTo, turnTo } from "./calendar-arrows.ts";
import {
  askedDay,
  type AskedDay,
  type CalendarField,
  holdsNumber,
  monthIn,
  monthValue,
  numberOf,
  showsDay,
  yearAndMonth,
} from "./calendar-date.ts";
import {
  besideDays,
  dayIsOn,
  fieldsAround,
  innermost,
  letGo,
  type Numbers,
  numbersOnPage,
  pressPart,
} from "./calendar-page.ts";
import { arrowsIn, titleIn, type Way } from "./calendar-title.ts";
import { dispatchClick } from "./click.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { heldChange } from "./held-step.ts";
import { personsNow, withNoDialog } from "./step.ts";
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

/** The day asked for in a box, and what its page showed before the box had the focus. */
interface Asked {
  readonly day: AskedDay;
  readonly before: JSHandle<Numbers>;
}

/**
 * `other`: the box shows another answer than it did, and not the day asked for. `stopped`: what the
 * box asks by now stops the act. When nothing was picked, `shownYear` is the year a calendar opened
 * at, which tells how its page counts the years.
 */
export type DayPicked<R> =
  | "picked"
  | "other"
  | { readonly stopped: R }
  | { readonly shownYear?: number };

/** A list or a box of the calendar, on its page and as it was read. */
interface Part {
  readonly on: ElementHandle;
  readonly read: CalendarField;
}

/** One month of days as the page draws it now. */
interface Days {
  /** The part of the page that shows `day`, when the month has it. */
  readonly cell: (day: number) => Promise<ElementHandle | null>;
}

/** One whose year and month stand in lists or boxes. */
interface Listed extends Days {
  readonly year: Part;
  readonly month: Part;
}

/** One whose title says its year and its month. */
interface Turning extends Days {
  readonly year: number;
  readonly month: number;
  /** The one part that turns it `way`, when the page proves that there is one. */
  readonly arrow: (way: Way) => Promise<ElementHandle | null>;
}

type Calendar = Listed | Turning;
const turns = (calendar: Calendar): calendar is Turning => "arrow" in calendar;

/** Runs `use` with a way to keep handles, and lets go of them all after it. */
async function withHandles<A>(
  use: (keep: <H extends JSHandle>(handle: H) => H) => Promise<A>,
): Promise<A> {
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

type Keep = <H extends JSHandle>(handle: H) => H;

/** The calendar as it opened, a way to keep handles, and how the act goes. */
interface Going {
  readonly calendar: Calendar;
  readonly keep: Keep;
  readonly working: Working;
}

/** The calendar the page shows, when it shows one alone. */
async function calendarNow(
  box: ElementHandle,
  before: Asked["before"],
  keep: Keep,
): Promise<Calendar | undefined> {
  const kit = keep(await box.evaluateHandle(kitOnPage));
  const numbers = keep(await box.evaluateHandle(numbersOnPage, { kit, before }));
  const month = monthIn(await numbers.evaluate(({ words }) => [...words]));
  if (month === undefined) return undefined;
  const { at, days } = month;
  const fields = keep(await box.evaluateHandle(fieldsAround, { kit, numbers, at, days }));
  const read = await fields.evaluate((found) => found.read.map((one) => ({ ...one })));
  const places = yearAndMonth(read);
  const cell = async (day: number) =>
    day > days
      ? null
      : keep(await numbers.evaluateHandle((all, one) => all.cells[one], at + day - 1)).asElement();
  if (places === undefined) {
    const beside = keep(await box.evaluateHandle(besideDays, { kit, numbers, at, days }));
    const said = await beside.evaluate((found) => found.read.map((one) => ({ ...one })));
    const title = titleIn(said, days);
    const arrow = async (way: Way) =>
      keep(await beside.evaluateHandle(innermost, { kit, at: arrowsIn(said, way) })).asElement();
    return title && { ...title, arrow, cell };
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

const isThere = (part: ElementHandle) => part.evaluate((node) => node.isConnected);

/** Sets a year or a month as a person does, by its list or by typing and letting a key go. */
async function set({ on, read }: Part, value: string, { page, ended }: Working): Promise<void> {
  const wait = { timeout: SHOWS_MS, signal: ended };
  if (read.options !== undefined) await on.selectOption({ value }, wait);
  else {
    await on.fill(value, wait);
    // A page that heard the text may have drawn its calendar anew, with another box for the year.
    if (await isThere(on)) await on.press("End", wait);
  }
  agentUses(page);
}

/** The value that sets `asked` in the list or box of a year, when it can be set there. */
function yearValue({ options }: CalendarField, asked: string): string | undefined {
  if (options === undefined) return asked;
  const listed = options.find((one) => holdsNumber(one, asked));
  return listed?.off === true ? undefined : listed?.value;
}

/** Presses `part` as `pressPart` does, and gives whether it did. */
async function pressed(
  part: ElementHandle,
  button: boolean,
  { keep, working }: Going,
): Promise<boolean> {
  const kit = keep(await part.evaluateHandle(kitOnPage));
  return withNoDialog(part, async () => {
    working.stillAtWork();
    if (!(await part.evaluate(pressPart, { kit, button }))) return false;
    agentUses(working.page);
    return true;
  });
}

/** Turns `opened` by its arrows to the month of the day asked for, and gives what it shows there. */
function turnedTo(
  box: ElementHandle,
  opened: Turning,
  { day, before }: Asked,
  going: Going,
): Promise<Turning | undefined> {
  const { keep, working } = going;
  // Some pages hear a click and others the mouse's button, which the first press tells.
  let heard = [false, true];
  return turnTo(day, opened, async (was, way) => {
    const turned = async () => {
      const now = await calendarNow(box, before, keep);
      return now !== undefined && turns(now) && monthsTo({ ...was, day: 1 }, now) !== 0
        ? now
        : undefined;
    };
    const arrow = await was.arrow(way);
    if (arrow === null) return undefined;
    for (const button of heard) {
      if (!(await heldChange(box, working, () => pressed(arrow, button, going)))) return undefined;
      // Nothing more is pressed once what the page sent for a turn waits.
      if (working.sent()) return undefined;
      const now = await until(turned, working);
      if (now === undefined) continue;
      heard = [button];
      return now;
    }
    return undefined;
  });
}

/** Goes to the month of `asked` in its calendar, and gives the part that shows its day. */
async function dayOf(
  box: ElementHandle,
  aim: Asked,
  going: Going,
): Promise<ElementHandle | null | undefined> {
  const { day: asked, before } = aim;
  const { calendar, keep, working } = going;
  if (turns(calendar)) return (await turnedTo(box, calendar, aim, going))?.cell(asked.day);
  const now = () =>
    until(async () => {
      const shown = await calendarNow(box, before, keep);
      return shown && turns(shown) ? undefined : shown;
    }, working);
  const typed = String(asked.year);
  const wanted = yearValue(calendar.year.read, typed);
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
  if (shown === undefined || !holdsNumber(shown.year.read, typed)) return undefined;
  return holdsNumber(shown.month.read, value) ? shown.cell(asked.day) : undefined;
}

/** Presses `cell` as a plain event, when a person could, and gives whether it did. */
async function pressDay(cell: ElementHandle, { keep, working }: Going): Promise<boolean> {
  const kit = keep(await cell.evaluateHandle(kitOnPage));
  if (!(await cell.evaluate(dayIsOn, kit))) return false;
  working.stillAtWork();
  if (!(await cell.evaluate(dispatchClick, null))) return false;
  agentUses(working.page);
  return true;
}

/** Whether `calendar` shows the month of `day`. */
const opensAt = (calendar: Calendar, day: AskedDay): boolean =>
  turns(calendar)
    ? monthsTo(day, calendar) === 0
    : holdsNumber(calendar.year.read, String(day.year)) &&
      holdsNumber(calendar.month.read, monthValue(calendar.month.read, day.month) ?? "");

/** Picks the day in the calendar that opened with `box`, which has the focus. */
async function pickDay(
  box: ElementHandle,
  asked: Asked,
  going: Going,
): Promise<"picked" | "other" | undefined> {
  const { working, calendar } = going;
  const was = await box.inputValue();
  if (showsDay(was, asked.day) === "yes") return "picked";
  // A calendar opens at the month of the day its box holds.
  const opensThere = opensAt(calendar, asked.day);
  const cell = await dayOf(box, asked, going);
  const changed = async () => {
    const value = await box.inputValue();
    return value === was ? undefined : value;
  };
  // The tab is the person's once the page sent something, and the day may stand in its box by then.
  const shows = () => (personsNow(working) ? changed() : until(changed, working));
  // Some boxes change with the month alone, which is no day of the agent's.
  if (!cell || !(await heldChange(box, working, () => pressDay(cell, going))))
    return (await changed()) === undefined ? undefined : "other";
  let now = await shows();
  // Some calendars hear the mouse's button alone.
  if (now === undefined && !personsNow(working)) {
    await heldChange(box, working, () => pressed(cell, true, going));
    now = await shows();
  }
  // Pressed again, a day that stood there changes nothing.
  if (now === undefined)
    return opensThere && showsDay(was, asked.day) !== "no" ? "picked" : undefined;
  return showsDay(now, asked.day) === "no" ? "other" : "picked";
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
 * calendar that opens with it. The page may ask something else in the box by then, so `judge` is
 * asked before anything in the calendar changes.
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
      box.evaluateHandle(numbersOnPage, {
        kit: keep(await box.evaluateHandle(kitOnPage)),
        before,
      });
    const before = keep(await shown(own));
    return use(async (working) => {
      const read = () => calendarNow(box, before, keep);
      const calendar = await (day === undefined ? read() : until(read, working));
      if (calendar === undefined) return {};
      const stopped = day && (await judge());
      working.stillAtWork();
      const going = { calendar, keep, working };
      const came = stopped ?? (day && (await pickDay(box, { day, before }, going)));
      if (came === "picked" || came === "other") return came;
      working.stillAtWork();
      const opened = await shown(before);
      leftOpen.set(page, opened);
      // The year typed in has the focus, and a calendar that closes as it is left waits for that.
      const kit = keep(await box.evaluateHandle(kitOnPage));
      if (day !== undefined && stopped === undefined)
        await heldChange(box, working, () => box.evaluate(letGo, { kit, opened }));
      if (came !== undefined) return { stopped: came };
      const year = turns(calendar) ? calendar.year : numberOf(calendar.year.read.value);
      return Number.isNaN(year) ? {} : { shownYear: year };
    });
  });
