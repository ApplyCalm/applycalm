// Reads the title that says the month and the year of the days a calendar shows, and the names of
// months in the text of a box (calendar-date.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { foldedWords } from "./guard/fold.ts";
import { MONTH_NAMES } from "./month-names.ts";

/** A month as a calendar's title says it, counted as its page counts. */
export interface YearAndMonth {
  readonly year: number;
  readonly month: number;
}

const NAMES = new Map<string, readonly number[]>();
for (const [at, names] of MONTH_NAMES.entries())
  for (const name of names.split("|")) NAMES.set(name, [...(NAMES.get(name) ?? []), at + 1]);
// "كانون الثاني" has two words, and Mongolian writes some months in three.
const MOST_WORDS = 3;

/** A word, or the name of a month with the months it may be. */
interface Item {
  readonly word: string;
  readonly months?: readonly number[] | undefined;
}

/** Each of `words` in its order, those of one month's name as one. */
export function itemsIn(words: readonly string[]): readonly Item[] {
  const items: Item[] = [];
  let at = 0;
  while (at < words.length) {
    let long = MOST_WORDS;
    while (long > 1 && !NAMES.has(words.slice(at, at + long).join(" "))) long -= 1;
    const word = words.slice(at, at + long).join(" ");
    items.push({ word, months: NAMES.get(word) });
    at += long;
  }
  return items;
}

// The small words that titles hold beside a month and a year.
const SMALL = new Set(
  "de del di of the month year thang nam gada r g m ж оны сар г р год года рік року 年 月 년 월 ه م"
    .split(" ")
    .map(foldedWords),
);
/** Whether `word` is one of the small words that stand beside a month and a year. */
export const isSmall = (word: string): boolean => SMALL.has(word);
const isYear = (number: number) => number >= 1000 && number <= 9999;

/** The years, the other numbers and the months in `said`, or nothing when it says any other word. */
function partsOf(said: string) {
  const words = foldedWords(said);
  const items = itemsIn(words.match(/[^\d ]+/g) ?? []);
  if (items.some(({ word, months }) => months === undefined && !isSmall(word))) return undefined;
  const numbers = (words.match(/\d+/g) ?? []).map(Number);
  return {
    years: numbers.filter(isYear),
    others: numbers.filter((one) => !isYear(one)),
    named: items.flatMap(({ months }) => (months === undefined ? [] : [months])),
  };
}

/** Whether `said` is a title or a part of one, as the buttons "December" and "2026" are. */
export function saysTitle(said: string): boolean {
  const { years = [], others = [], named = [] } = partsOf(said) ?? {};
  const isOne = years.length + named.length > 0 && years.length <= 1;
  return isOne && others.length <= (named.length === 0 && years.length === 1 ? 1 : 0);
}

/** The year `said` names as a title, and the months it may mean, when it names one of each and no day. */
function monthsSaid(said: string): { year: number; months: readonly number[] } | undefined {
  const { years = [], others = [], named = [] } = partsOf(said) ?? {};
  const [year, ...more] = years;
  const [number, ...numbers] = others;
  if (year === undefined || more.length + numbers.length > 0) return undefined;
  if (number !== undefined && named.length > 0) return undefined;
  const [first = [], ...rest] = number === undefined ? named : [[number]];
  const months = first.filter(
    (month) => month >= 1 && month <= 13 && rest.every((names) => names.includes(month)),
  );
  return months.length === 0 ? undefined : { year, months };
}

// The years in which a calendar is taken for ours, whose months have days that are known.
const OURS = { from: 1900, to: 2200 };

/** Where a title stands: the place of its chain, and of the link in it. */
export type Place = readonly [chain: number, link: number];

/**
 * The title over `days` days, where each of `chains` is what a part that shows a year says, then the
 * part around it and so on. Each chain's first title counts, and two that differ say nothing. A month
 * of our calendar has to have so many days, which also tells a name that two languages use for two
 * months, and a title that changed before its days did.
 */
export function titleIn(
  chains: readonly (readonly string[])[],
  days: number,
): { readonly title: YearAndMonth; readonly places: readonly Place[] } | undefined {
  const found = chains.flatMap((chain, at) => {
    const link = chain.findIndex((said) => monthsSaid(said) !== undefined);
    const said = monthsSaid(chain[link] ?? "");
    return said === undefined ? [] : [{ ...said, place: [at, link] as const }];
  });
  const [first] = found;
  if (first === undefined) return undefined;
  const { year, months } = first;
  if (!found.every((one) => one.year === year && one.months.join() === months.join()))
    return undefined;
  const isOurs = year >= OURS.from && year <= OURS.to;
  const fits = (month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate() === days;
  const [month, ...others] = isOurs ? months.filter(fits) : months;
  if (month === undefined || others.length > 0) return undefined;
  return { title: { year, month }, places: found.map(({ place }) => place) };
}
