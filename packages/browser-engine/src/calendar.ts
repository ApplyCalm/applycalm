// Picks a day in the calendar a page opens for a read-only box (open-box.ts), as a person would: its
// year, its month, then the day. It acts only on parts that showed with that box, and only on one
// month of days beside one year and one month, in lists that hold them or in a title between arrows
// that turn it (calendar-turning.ts). What the page sends meanwhile waits for the person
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
import { fieldsAround, letGo, type Numbers, numbersOnPage } from "./calendar-page.ts";
import { pressPart, type Proof } from "./calendar-parts.ts";
import {
  type Arrow,
  type Days,
  isSameArrow,
  isSettled,
  type Keep,
  showsSame,
  type Turning,
  turningOf,
} from "./calendar-turning.ts";
import type { Way } from "./calendar-words.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { heldChange, heldPress, unheld } from "./held-step.ts";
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

/** One whose year and month stand in lists or boxes. */
interface Listed extends Days {
  readonly year: Part;
  readonly month: Part;
}

type Calendar = Listed | Turning;
const turns = (calendar: Calendar): calendar is Turning => "arrow" in calendar;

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
    const turning = await turningOf({ box, on: { kit, numbers, at, days }, fields }, keep);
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

/** Whether `calendar` shows the month of `day`. */
const opensAt = (calendar: Calendar, day: AskedDay): boolean =>
  turns(calendar)
    ? monthsTo(day, calendar) === 0
    : holdsNumber(calendar.year.read, String(day.year)) &&
      holdsNumber(calendar.month.read, monthValue(calendar.month.read, day.month) ?? "");

/** Presses `on` as `pressPart` does while `proof` still holds, and gives whether it did. */
async function pressed(
  on: ElementHandle,
  button: boolean,
  proof: Proof | { readonly near: Arrow["near"] },
  working: Working,
): Promise<boolean> {
  const kit = await on.evaluateHandle(kitOnPage);
  try {
    return await withNoDialog(on, async () => {
      working.stillAtWork();
      if (!(await on.evaluate(pressPart, { kit, button, proof }))) return false;
      agentUses(working.page);
      return true;
    });
  } finally {
    // A page that is gone took it with it.
    await Promise.allSettled([kit.dispose()]);
  }
}

/** A calendar as it was read once, and the end of the handles of that read. */
interface Reading {
  readonly shows: Turning;
  readonly end: () => Promise<void>;
}

/** Reads the calendar of `box` again and again, when it is one that turns, and ends what is left. */
function readings(box: ElementHandle, before: Asked["before"]) {
  const opened = new Set<Pick<Reading, "end">>();
  const read = async (): Promise<Reading | undefined> => {
    const kept: JSHandle[] = [];
    const end = async () => {
      await Promise.allSettled(kept.splice(0).map((handle) => handle.dispose()));
    };
    // What a read that fails halfway kept ends with the others.
    opened.add({ end });
    const shows = await calendarNow(box, before, (handle) => {
      kept.push(handle);
      return handle;
    });
    if (shows !== undefined && turns(shows)) return { shows, end };
    await end();
    return undefined;
  };
  return { read, endAll: () => Promise.all([...opened].map(({ end }) => end())) };
}

/** Turns `opened` by its arrows to the month of the day asked for, and gives what it showed there. */
async function turnedTo(
  box: ElementHandle,
  opened: Turning,
  { day, before }: Asked,
  { working }: Going,
): Promise<Turning | undefined> {
  const { read, endAll } = readings(box, before);
  /** Presses `arrow`, unless the calendar is another by now or proves another part. */
  const press = async (was: Turning, way: Way, arrow: Arrow, button: boolean) => {
    const now = await read();
    const same = now !== undefined && showsSame(now.shows, was);
    const proven = same ? await now.shows.arrow(way) : null;
    const isIt = proven !== null && (await isSameArrow(proven, arrow));
    const done = isIt && (await pressed(proven.on, button, { near: proven.near }, working));
    await now?.end();
    return done;
  };
  /** The month the page shows once `was` turned and its days are that month's. */
  const turned = async (was: Turning): Promise<Reading | undefined> => {
    let last: Reading | undefined;
    return until(async () => {
      const now = await read();
      const isOther = now !== undefined && monthsTo({ ...was, day: 1 }, now.shows) !== 0;
      const isNew = isOther && (await isSettled(now.shows, was, last?.shows));
      await last?.end();
      last = isOther ? now : undefined;
      if (!isOther) await now?.end();
      return isNew ? now : undefined;
    }, working);
  };
  // Some pages hear a click and others the mouse's button. The one that turned it last goes first, as
  // a turn that comes late may be the other's.
  let ways = [false, true];
  let here: Reading | undefined;
  const turn = async (was: Turning, way: Way, mayPress: () => boolean) => {
    const arrow = await was.arrow(way);
    for (const button of arrow === null ? [] : ways) {
      if (arrow === null || !mayPress()) return undefined;
      const done = await heldPress(box, working, () => press(was, way, arrow, button));
      // Nothing more is pressed once what the page sent for a turn waits.
      if (!done || working.sent()) return undefined;
      const now = await turned(was);
      if (now === undefined) continue;
      ways = [button, !button];
      await here?.end();
      here = now;
      return now.shows;
    }
    return undefined;
  };
  try {
    return await turnTo(day, opened, turn);
  } finally {
    await endAll();
  }
}

/** Goes to the month of `asked` by the lists of `calendar`, and gives what it shows there. */
async function listedAt(
  box: ElementHandle,
  calendar: Listed,
  { day: asked, before }: Asked,
  { keep, working }: Going,
): Promise<Listed | undefined> {
  const now = () =>
    until(async () => {
      const shown = await calendarNow(box, before, keep);
      return shown === undefined || turns(shown) ? undefined : shown;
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
  return shown !== undefined && opensAt(shown, asked) ? shown : undefined;
}

/** Presses the day asked for, when the page shows its month as `there` did, and gives whether it did. */
const pressDay = (
  box: ElementHandle,
  there: Calendar,
  { day, before }: Asked,
  { button, working }: { readonly button: boolean; readonly working: Working },
): Promise<boolean> =>
  withHandles(async (keep) => {
    const now = await calendarNow(box, before, keep);
    if (now === undefined || !opensAt(now, day)) return false;
    if (turns(now) !== turns(there)) return false;
    if (turns(now) && turns(there) && !showsSame(now, there)) return false;
    // A page that says things over a socket may send more than its day by a press that nothing holds.
    if ((button || turns(now)) && unheld(working.page)) return false;
    const cell = await now.cell(day.day);
    return cell !== null && pressed(cell.on, button, { day: cell.word }, working);
  });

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
  const there = await (turns(calendar)
    ? turnedTo(box, calendar, asked, going)
    : listedAt(box, calendar, asked, going));
  const changed = async () => {
    const value = await box.inputValue();
    return value === was ? undefined : value;
  };
  // The tab is the person's once the page sent something, and the day may stand in its box by then.
  const shows = () => (personsNow(working) ? changed() : until(changed, working));
  const press = (button: boolean) =>
    there === undefined
      ? false
      : heldChange(box, working, () => pressDay(box, there, asked, { button, working }));
  // Some boxes change with the month alone, which is no day of the agent's.
  if (!(await press(false))) return (await changed()) === undefined ? undefined : "other";
  let now = await shows();
  // Some calendars hear the mouse's button alone.
  if (now === undefined && !working.sent() && !personsNow(working) && (await press(true)))
    now = await shows();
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
      if (day !== undefined && stopped === undefined && !working.sent())
        await heldChange(box, working, () => box.evaluate(letGo, { kit, opened }));
      if (came !== undefined) return { stopped: came };
      const year = turns(calendar) ? calendar.year : numberOf(calendar.year.read.value);
      return Number.isNaN(year) ? {} : { shownYear: year };
    });
  });
