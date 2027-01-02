// The question a list's first option asks, as "Select country of birth" does. A list with no name
// right after a birth date asks that, and not the birth date, as the owner chose on 2026-12-25.
// After an ID, and wherever this finds no question it knows, it asks what the field before it does
// (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { asksToChoose, isAnyPart } from "../answer-words.ts";
import { withCyrillicI } from "./cyrillic-i.ts";
import { MONTHS } from "./first-option-months.ts";
import { RUN_AROUND, RUN_TOPICS, TOPICS } from "./first-option-words.ts";
import { fold, foldedWords } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { holdsOdd } from "./odd.ts";
import { inTables, onlyOf } from "./phrases.ts";
import { UNSPACED } from "./private-words.ts";
import { isSensitive } from "./sensitive.ts";

// A longer option is a sentence.
const LONGEST = 80;
// The lines, stars and dots a page draws around such an option.
const AROUND = /^[\s\-–—_=*.…:<>[\]()|~]+|[\s\-–—_=*.…:<>[\]()|~]+$/gu;
const phrases = (lists: readonly string[], unspaced: boolean) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));
/** Whether a text asks for one of the things of first-option-words.ts, and says nothing else. */
const isTopic = onlyOf(
  [...phrases(TOPICS, false), ...phrases(RUN_TOPICS, true)],
  [
    ...phrases(["the, a, your, my, please"], false),
    ...phrases(RUN_AROUND, true),
    ...inTables(LANGUAGES, ({ asking }) => asking),
  ],
);
const wordsOf = (text: string): readonly string[] => text.match(/[\p{L}\p{M}]+/gu) ?? [];

/** `text` without the words of asking it starts or ends with, or nothing where it has none. */
function lessChoose(text: string): string | undefined {
  if (!asksToChoose(text)) return undefined;
  const isRun = UNSPACED.test(text);
  const parts = isRun ? Array.from(text) : text.split(/\s+/);
  const said = (from: number, to?: number) => parts.slice(from, to).join(isRun ? "" : " ");
  // The fewest that say it, as the others are the question. Some languages put them last.
  const counts = parts.map((_, at) => at).slice(1);
  const before = counts.find((count) => asksToChoose(said(0, count)));
  if (before !== undefined) return said(before).trim();
  const after = counts.findLast((count) => asksToChoose(said(count)));
  return after === undefined ? undefined : said(0, after).trim();
}

const MONTH_WORDS = new Set(MONTHS.flatMap((words) => foldedWords(words).split(" ")));
// Those that the name of a country also holds, as "Svalbard and Jan Mayen" does.
const IN_COUNTRIES = new Set("ara de des jaan jan sen yan нов сар сен сент јан იან ጃን".split(" "));
// A date in Chinese numbers is one all of them, one with a year, or a month and what is beside it,
// or one that ends as a date does. A place may hold a day of its own, as "四日市市" does.
const HAN = "[〇零一二三四五六七八九十廿卅百千两兩正元初闰閏冬腊臘]";
const HAN_END =
  "(?:出?生(?:まれ)?|份(?:出生)?|前|后|後|以[前后後]|初|末|底|晚|[间間节節]|左右|[上中下]旬|頃|ごろ|(?:星期|[周週])?[一二三四五六日天]|[月火水木金土日](?:曜日?)?)";
const HAN_DATE = new RegExp(
  `^${HAN}+$|${HAN}{2}年|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]年|年${HAN}+月|月${HAN}|${HAN}[年月日号號]${HAN_END}?$`,
  "u",
);
// A line a page draws between its options.
const A_LINE = /^[\s\p{P}=<>|~+]*$/u;
// Ukrainian writes this sign as an apostrophe, and it is a phonetic letter elsewhere (odd.ts).
const APOSTROPHE = /(?<=\p{sc=Cyrillic})\u02BC(?=\p{sc=Cyrillic})/gu;

/** Whether `option` holds a digit or the name of a month, is a part of a date and no more, or is a sign. */
export function mayBeADate(option: string): boolean {
  const plain = option.normalize("NFKC");
  if (/\p{N}/u.test(plain) || HAN_DATE.test(plain.replaceAll(/[^\p{L}]/gu, ""))) return true;
  const words = wordsOf(plain);
  if (words.length === 0) return !A_LINE.test(plain);
  const folded = wordsOf(foldedWords(option));
  // One letter is a month in some language, and beside other words it may be anything.
  return (
    folded.every((word) => MONTH_WORDS.has(word) || isAnyPart(word)) ||
    words.every(isAnyPart) ||
    folded.some((word) => word.length > 1 && MONTH_WORDS.has(word) && !IN_COUNTRIES.has(word))
  );
}

/** A list's first option, and what it asks, which the page is still asked about (own-question.ts). */
export interface OwnQuestion {
  readonly option: string;
  readonly asks: string;
}

/**
 * What the list of `options` asks by the first one, or nothing where that asks for none of the things
 * this knows, or where one of the others may be a date, a part of it or a number. A Latin "i" in a
 * Cyrillic word reads as its own letter, as in a field's words.
 */
export function questionIn([option = "", ...others]: readonly string[]): OwnQuestion | undefined {
  const first = withCyrillicI(option);
  const own = first.replaceAll(AROUND, "");
  if (own === "" || own.length > LONGEST || holdsOdd(first)) return undefined;
  const asks = lessChoose(own);
  if (asks === undefined || !isTopic(fold(asks))) return undefined;
  // What only the person answers stays theirs by the words of asking too.
  if (isSensitive({ name: own }) || isSensitive({ name: asks })) return undefined;
  const each = others.map((other) => withCyrillicI(other).replaceAll(APOSTROPHE, "'"));
  const isKnown =
    each.some((one) => wordsOf(one).length > 0) &&
    !each.some((one) => holdsOdd(one) || mayBeADate(one));
  return isKnown ? { option, asks } : undefined;
}
