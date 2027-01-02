// What a calendar a page draws says in numbers: the day the agent asks for, the run of days of one
// month, its month and its year, and whether a box shows that day (calendar.ts). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { isSmall, itemsIn } from "./calendar-title.ts";
import { foldedWords, plainDigits } from "./guard/fold.ts";

/** A day as the page's own calendar counts it, whichever that is. */
export interface AskedDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const ASKED = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

/** The day `text` asks for as year-month-day, in digits of any script. */
export function askedDay(text: string): AskedDay | undefined {
  const [, year, month, day] = (ASKED.exec(plainDigits(text.trim())) ?? []).map(Number);
  if (year === undefined || month === undefined || day === undefined) return undefined;
  const fits = year >= 1000 && month >= 1 && month <= 13 && day >= 1 && day <= 32;
  return fits ? { year, month, day } : undefined;
}

/** The number `words` are, in digits of any script, or no number at all. */
export const numberOf = (words: string): number =>
  /^\d+$/.test(plainDigits(words.trim())) ? Number(plainDigits(words.trim())) : Number.NaN;

/**
 * Where the days 1 to the last of each month in `words` start, and how many they are. `words` are the
 * short numbers a page shows, in order, where days of the months around one may stand too.
 */
export function monthsIn(words: readonly string[]): readonly { at: number; days: number }[] {
  const numbers = words.map(numberOf);
  return numbers.flatMap((number, at) => {
    if (number !== 1) return [];
    let days = 1;
    while (numbers[at + days] === days + 1) days += 1;
    return days >= 28 && days <= 32 ? [{ at, days }] : [];
  });
}

/** The one month in `words`, as `monthsIn` gives it. */
export function monthIn(words: readonly string[]): { at: number; days: number } | undefined {
  const [month, ...others] = monthsIn(words);
  return others.length === 0 ? month : undefined;
}

/** An option of a list in a calendar. One that is `off` can't be chosen. */
interface Listed {
  readonly value: string;
  readonly words: string;
  readonly off?: boolean;
}

/** A list or a box in a calendar, as its page shows it. */
export interface CalendarField {
  readonly value: string;
  /** The options of a list, and nothing for a box to type in. */
  readonly options?: readonly Listed[];
}

/** What a field holds, and what a person reads in it, as a list shows the words of its option. */
export const heldIn = ({ value, options }: CalendarField) => ({
  value,
  words: options?.find((one) => one.value === value)?.words ?? value,
});

const isYear = (words: string) => numberOf(words) >= 1000 && numberOf(words) <= 9999;

/** Whether an option is a year. One that shows another year than its value counts them in two ways. */
const listsYear = ({ value, words }: Listed): boolean =>
  isYear(value) && (Number.isNaN(numberOf(words)) || numberOf(words) === numberOf(value));

/** Which one of `fields` holds the year, and which the month, when just one of each does. */
export function yearAndMonth(
  fields: readonly CalendarField[],
): { readonly year: number; readonly month: number } | undefined {
  const places = (holds: (field: CalendarField) => boolean) =>
    fields.flatMap((field, at) => (holds(field) ? [at] : []));
  const [year, ...years] = places(({ value, options }) =>
    options === undefined ? isYear(value) : options.length > 0 && options.every(listsYear),
  );
  // Some calendars have a thirteenth month.
  const [month, ...months] = places(
    ({ options = [] }) =>
      options.length > 0 &&
      options.every((one) => numberOf(one.value) >= 0 && numberOf(one.value) <= 13),
  );
  if (year === undefined || month === undefined || years.length + months.length > 0)
    return undefined;
  return { year, month };
}

const MONTHS = Array.from({ length: 12 }, (_, at) =>
  new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(2027, at, 1)))
    .toLowerCase(),
);

/** The month an English name tells, whole or cut to three letters, from 1, or 0 for no month. */
const monthNamed = (word: string): number => {
  const said = word
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^sept$/, "sep");
  return 1 + MONTHS.findIndex((name) => said === name || said === name.slice(0, 3));
};

/**
 * The value of the option of `month` in a list of months, when it can be chosen. A name that English
 * shares, as "April", tells how far the values stand from the months. With none, a 0 and no 12 tells
 * that the page counts from 0, and a 12 and no 0 that it counts from 1.
 */
export function monthValue({ options = [] }: CalendarField, month: number): string | undefined {
  const [apart, ...others] = new Set(
    options.flatMap(({ value, words }) =>
      monthNamed(words) === 0 ? [] : [numberOf(value) - monthNamed(words)],
    ),
  );
  if (others.length > 0) return undefined;
  const has = (number: number) => options.some(({ value }) => numberOf(value) === number);
  const from = has(0) === has(12) ? undefined : has(0) ? -1 : 0;
  const by = apart ?? from;
  if (by === undefined) return undefined;
  const found = options.find(({ value }) => numberOf(value) === month + by);
  return found?.off === true ? undefined : found?.value;
}

/** Whether `field`, a year or a month, shows `value` already. */
export const holdsNumber = (field: CalendarField, value: string): boolean =>
  numberOf(field.value) === numberOf(value);

const TIME = /(?<!\d)\d{1,2}(?::\d{2}){1,2}\s*(?:[ap]m\b)?/giu;

// The names of months that are also a day of the week in some language, as "mar" is Tuesday in Spanish.
const ALSO_WEEKDAYS = new Set("sat sub mawrth maw lun mar sab sen mei tir sht paz".split(" "));

const isNumber = (token: string): boolean => /^\d/.test(token);
/** The names of months in `words`, and the words that may be one. Small ones and "th" go with a day. */
const mayBeMonths = (words: readonly string[]) =>
  itemsIn(words).filter(
    ({ word, months }) => months !== undefined || (word.length > 2 && !isSmall(word)),
  );

/**
 * The words that say the month in `tokens`, which hold a day and a year: what stands between those two,
 * or else the names right before them, or the word after. A weekday comes before the month's name.
 */
function monthWords(tokens: readonly string[]) {
  const [first, last] = [tokens.findIndex(isNumber), tokens.findLastIndex(isNumber)];
  const between = mayBeMonths(tokens.slice(first + 1, last));
  if (between.length > 0) return between;
  const before = mayBeMonths(tokens.slice(0, first));
  if (before.length === 0) return mayBeMonths(tokens.slice(last + 1)).slice(0, 1);
  const names = before.slice(before.findLastIndex(({ months }) => months === undefined) + 1);
  const [weekday, ...others] = names;
  return weekday !== undefined && others.length > 0 && ALSO_WEEKDAYS.has(weekday.word)
    ? others
    : names;
}

const tokensIn = (said: string): readonly string[] => foldedWords(said).match(/\d+|[^\d ]+/g) ?? [];

/** Whether a word of `said` is surely the name of another month than `month`, wherever it stands. */
const namesOther = (said: string, month: number): boolean =>
  itemsIn(tokensIn(said)).some(
    ({ word, months }) =>
      months !== undefined && !months.includes(month) && !ALSO_WEEKDAYS.has(word),
  );

/**
 * Whether the words of `said`, which holds a day and a year, name `month`. `unnamed` is a word that no
 * language is known for, or names that leave it open which month they are.
 */
function namesMonth(said: string, month: number): "no" | "yes" | "unnamed" {
  const tokens = tokensIn(said);
  if (tokens.every(isNumber)) return "no";
  const named = monthWords(tokens).flatMap(({ months }) => (months === undefined ? [] : [months]));
  if (named.length === 0) return "unnamed";
  if (!named.some((months) => months.includes(month))) return "no";
  return named.every(([one, ...others]) => one === month && others.length === 0)
    ? "yes"
    : "unnamed";
}

/**
 * How a box that says `value` shows `asked`: `no`, `yes`, `swapped` where the day and the month may
 * stand the other way round, or `unnamed` where the month is in words that no language is known for.
 */
export function showsDay(
  value: string,
  { year, month, day }: AskedDay,
): "no" | "yes" | "swapped" | "unnamed" {
  const said = plainDigits(value).replaceAll(TIME, " ");
  const numbers = (said.match(/\d+/g) ?? []).map(Number);
  // A year of two digits is only one where no whole year stands.
  const short = numbers.every((one) => one < 1000);
  const at = numbers.lastIndexOf(short ? year % 100 : year);
  if (at < 0 || namesOther(said, month)) return "no";
  const others = numbers.toSpliced(at, 1);
  if (others.length === 1) {
    return others[0] === day ? namesMonth(said, month) : "no";
  }
  const [first, second] = others;
  const inOrder = first === month && second === day;
  // No page writes the day right after a year that comes first.
  if (at === 0 && !short) return inOrder ? "yes" : "no";
  if (!inOrder && (first !== day || second !== month)) return "no";
  return day > 12 || day === month ? "yes" : "swapped";
}
