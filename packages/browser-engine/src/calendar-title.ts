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

/** A month a title says, and whether it is one of our calendar, whose days and weekdays are known. */
export interface Title extends YearAndMonth {
  readonly ours: boolean;
}

const NAMES = new Map<string, readonly number[]>();
for (const [at, names] of MONTH_NAMES.entries())
  for (const name of names.split("|")) NAMES.set(name, [...(NAMES.get(name) ?? []), at + 1]);
// "كانون الثاني" has two words, and Mongolian writes some months in three.
const MOST_WORDS = 3;

/** The months the names among `words` may be, a list for each name, and the other words. */
export function namesIn(words: readonly string[]): {
  named: (readonly number[])[];
  rest: string[];
} {
  const named: (readonly number[])[] = [];
  const rest: string[] = [];
  for (let at = 0; at < words.length;) {
    let long = MOST_WORDS;
    while (long > 0 && !NAMES.has(words.slice(at, at + long).join(" "))) long -= 1;
    if (long === 0) rest.push(words[at] ?? "");
    else named.push(NAMES.get(words.slice(at, at + long).join(" ")) ?? []);
    at += Math.max(long, 1);
  }
  return { named, rest };
}

const isYear = (number: number) => number >= 1000 && number <= 9999;
// Small words of a title, as "de" in Spanish and "năm" in Vietnamese. More of them, or a longer one,
// make a sentence or the days of a week.
const MOST_REST = 3;
const LONGEST_REST = 5;

/** The years and the other numbers of `said`, and the names of months in it, when it says little else. */
function partsOf(said: string) {
  const words = foldedWords(said);
  const numbers = (words.match(/\d+/g) ?? []).map(Number);
  const { named, rest } = namesIn(words.match(/[^\d ]+/g) ?? []);
  if (rest.length > MOST_REST || rest.some((word) => word.length > LONGEST_REST)) return undefined;
  const years = numbers.filter(isYear);
  return { years, others: numbers.filter((one) => !isYear(one)), named, rest };
}

// The small words that titles hold beside a month and a year.
const SMALL = new Set(
  "de del di of the month year thang nam gada r g m ж оны сар г р год года рік року 年 月 년 월 ه م"
    .split(" ")
    .map(foldedWords),
);

/** Whether `said` is a title or a part of one, as the buttons "December" and "2026" are. */
export function saysTitle(said: string): boolean {
  const { years = [], others = [], named = [], rest = [] } = partsOf(said) ?? {};
  const isOne = years.length + named.length > 0 && years.length <= 1;
  return (
    isOne &&
    rest.every((word) => SMALL.has(word)) &&
    others.length <= (named.length === 0 && years.length === 1 ? 1 : 0)
  );
}

// The years in which a month with a name is one of ours, and not of a calendar that counts otherwise.
const OURS = { from: 1900, to: 2200 };

/**
 * The month and the year `said` names as the title over `days` days, when it names one of each and
 * no day. A month of ours by its name has to have so many days, which also tells a name that two
 * languages use for two months, and a title that changed before its days did.
 */
export function titled(said: string, days: number): Title | undefined {
  const { years = [], others = [], named = [] } = partsOf(said) ?? {};
  const [year, ...more] = years;
  const [number, ...numbers] = others;
  if (year === undefined || more.length + numbers.length > 0) return undefined;
  if (number !== undefined && named.length > 0) return undefined;
  const [first = [], ...rest] = number === undefined ? named : [[number]];
  const all = first.filter((month) => month >= 1 && month <= 13);
  const may = all.filter((month) => rest.every((months) => months.includes(month)));
  const isNear = year >= OURS.from && year <= OURS.to;
  const fits = (month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate() === days;
  const [month, ...either] = isNear && number === undefined ? may.filter(fits) : may;
  if (month === undefined || either.length > 0) return undefined;
  return { year, month, ours: isNear && month <= 12 && fits(month) };
}

/**
 * The title over `days` days, where each of `chains` is what a part that shows a year says, then the
 * part around it and so on. Each chain's first title counts, and two that differ say nothing.
 */
export function titleIn(
  chains: readonly (readonly string[])[],
  days: number,
):
  | { readonly title: Title; readonly places: readonly (readonly [chain: number, link: number])[] }
  | undefined {
  const found = chains.flatMap((chain, at) => {
    const link = chain.findIndex((said) => titled(said, days) !== undefined);
    const title = titled(chain[link] ?? "", days);
    return title === undefined ? [] : [{ title, place: [at, link] as const }];
  });
  const [first] = found;
  const same = found.every(
    ({ title }) => title.year === first?.title.year && title.month === first.title.month,
  );
  return first !== undefined && same
    ? { title: first.title, places: found.map(({ place }) => place) }
    : undefined;
}
