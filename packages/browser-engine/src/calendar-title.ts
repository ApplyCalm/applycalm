// Reads what stands beside the days of a calendar: the title that says their month and year, and the
// arrows that turn the month (calendar-arrows.ts). An arrow is known by its words or by the marks its
// page wrote on it, never by where it stands or points, as that turns round from right to left. A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { isRead } from "./guard/english.ts";
import { foldedWords } from "./guard/fold.ts";
import { commandsTheirs, isRefused } from "./guard/step-words.ts";
import { isOne, setOf, wordsOf } from "./guard/words.ts";
import { MONTH_NAMES } from "./month-names.ts";

/** A month as a calendar's title says it, counted as its page counts. */
export interface YearAndMonth {
  readonly year: number;
  readonly month: number;
}

/** Which way an arrow turns a calendar. */
export type Way = "next" | "previous";

/** What a part says of a press on it. */
interface Told {
  /** Its words, and its names for a person who can't see it. */
  readonly label: string;
  /** What its page wrote on it for its own scripts and styles. */
  readonly marks: string;
}

/** A part of a calendar beside the days of its month. */
export interface Beside extends Told {
  /** What a person reads in it, with what its lists and boxes show. */
  readonly said: string;
  /** What the button or the link around it says of a press. */
  readonly outer: Told;
}

const NAMES = new Map<string, readonly number[]>();
for (const [at, names] of MONTH_NAMES.entries())
  for (const name of names.split("|")) NAMES.set(name, [...(NAMES.get(name) ?? []), at + 1]);
// "كانون الثاني" has two words, and Mongolian writes some months in three.
const MOST_WORDS = 3;

/** The months the names among `words` may be, a list for each name, and the other words. */
function namesIn(words: readonly string[]): { named: (readonly number[])[]; rest: string[] } {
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

// The years in which a month with a name is one of ours, and not of a calendar that counts otherwise.
const OURS = { from: 1900, to: 2200 };

/**
 * The month and the year `said` names as the title over `days` days, when it names one of each and
 * no day. A month by its name has to have so many days, which also tells a name that two languages
 * use for two months, and a title that changed before its days did.
 */
export function titled(said: string, days: number): YearAndMonth | undefined {
  const words = foldedWords(said);
  const numbers = (words.match(/\d+/g) ?? []).map(Number);
  const [year, ...years] = numbers.filter(isYear);
  const [number, ...others] = numbers.filter((one) => !isYear(one));
  if (year === undefined || years.length + others.length > 0) return undefined;
  const { named, rest } = namesIn(words.match(/[^\d ]+/g) ?? []);
  if (rest.length > MOST_REST || rest.some((word) => word.length > LONGEST_REST)) return undefined;
  const [first = [], ...more] = number === undefined ? named : [[number], ...named.map(() => [])];
  const may = first.filter((month) => month >= 1 && month <= 13);
  const all = may.filter((month) => more.every((months) => months.includes(month)));
  const isOurs = number === undefined && year >= OURS.from && year <= OURS.to;
  const fits = (month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate() === days;
  const [month, ...either] = isOurs ? all.filter(fits) : all;
  return month === undefined || either.length > 0 ? undefined : { year, month };
}

/** The month that the parts `read` beside `days` days say, when all that say one say the same. */
export function titleIn(read: readonly Beside[], days: number): YearAndMonth | undefined {
  const [title, ...others] = read.flatMap(({ said }) => titled(said, days) ?? []);
  const same = others.every(({ year, month }) => year === title?.year && month === title.month);
  return same ? title : undefined;
}

// The words of an arrow, as it says them and as its page marks it.
const WORDS: Readonly<Record<Way, ReadonlySet<string>>> = {
  next: setOf("next تالي قادم مقبل"),
  previous: setOf("prev previous سابق ماضي"),
};
// What else the name of an arrow may hold, also the name of a drawn sign that stands in its text.
const AROUND = setOf(
  "month go to the move switch navigate forward forwards backward backwards back show view calendar chevron arrow keyboard شهر الي انتقل انتقال اذهب ذهاب عرض تقويم",
);
const SIDE = /^(?:left|right)$/;
// An arrow that turns more than a month, as the double one beside the other does.
const LONGER = setOf("year years decade decades century super سنه سنوات عام اعوام عقد");

/** The words of `marks`, as in "nextMonth" and "picker__nav--next". */
const marksOf = (marks: string) => wordsOf(marks.replaceAll(/(\p{Ll})(\p{Lu})/gu, "$1 $2"));

const waysIn = (words: readonly string[]): readonly Way[] =>
  (["next", "previous"] as const).filter((way) => words.some((word) => isOne(word, WORDS[way])));

/**
 * Whether a press on what says `label` may be a turn of the month. English and Arabic may say nothing
 * else. In another language the page's own mark tells the arrow, and the guard knows no word of the
 * label for one that sends, saves, signs in, agrees or pays.
 */
function saysNoMore(label: string, marked: boolean): boolean {
  const turns = [WORDS.next, WORDS.previous, AROUND];
  const isOther = (word: string) => !SIDE.test(word) && !turns.some((of) => isOne(word, of));
  if (!wordsOf(label).some(isOther)) return true;
  return marked && !isRead(label) && !isRefused(label) && !commandsTheirs(label);
}

/** Which way a press on a part turns the month, when its words and its marks prove that it does. */
export function wayOf({ label, marks, outer }: Beside): Way | undefined {
  const labels = [label, outer.label];
  const marked = waysIn(marksOf(marks));
  const [way, ...others] = new Set([...waysIn(wordsOf(label)), ...marked]);
  if (way === undefined || others.length > 0) return undefined;
  if (labels.some((one) => /\p{N}/u.test(one))) return undefined;
  const all = [...labels.flatMap(wordsOf), ...marksOf(`${marks} ${outer.marks}`)];
  if (all.some((word) => isOne(word, LONGER))) return undefined;
  return labels.every((one) => saysNoMore(one, marked.length > 0)) ? way : undefined;
}

/** Where the parts stand in `read` that turn the month `way`. */
export const arrowsIn = (read: readonly Beside[], way: Way): readonly number[] =>
  read.flatMap((part, at) => (wayOf(part) === way ? [at] : []));
