// The question a list's first option asks, as "Select country of birth" does. A list with no name
// right after a birth date asks that, and not the birth date, as the owner chose on 2026-12-25.
// After an ID, and wherever this finds no question it knows, it asks what the field before it does
// (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { asksToChoose, isAnyPart } from "../answer-words.ts";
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

const MONTH_WORDS = new Set(MONTHS.flatMap((words) => words.split(" ")));
// Those that the name of a country also holds, as "Svalbard and Jan Mayen" does.
const IN_COUNTRIES = new Set(
  "ara d de des i jaan jan r sen yan нов сар сен сент јан ב იან ጃን".split(" "),
);
// A Chinese number, year, month or day in words, as "一九九五年五月" is, alone or after an era.
const HAN_DATE =
  /^[〇零一二三四五六七八九十廿卅百千两兩正元初闰閏]+$|[〇零一二三四五六七八九十廿卅正元][年月日号號]/u;

/** Whether `option` holds a digit or the name of a month, or is a part of a date and no more. */
function mayBeADate(option: string): boolean {
  if (/\p{N}/u.test(option) || HAN_DATE.test(option.replaceAll(/\s/g, ""))) return true;
  const words = wordsOf(option);
  const folded = wordsOf(foldedWords(option));
  return (
    folded.every((word) => MONTH_WORDS.has(word)) ||
    words.every(isAnyPart) ||
    folded.some((word) => MONTH_WORDS.has(word) && !IN_COUNTRIES.has(word))
  );
}

/** A list's first option, and what it asks, which the page is still asked about (own-question.ts). */
export interface OwnQuestion {
  readonly option: string;
  readonly asks: string;
}

/**
 * What the list of `options` asks by the first one, or nothing where that asks for none of the things
 * this knows, or where one of the others may be a date, a part of it or a number.
 */
export function questionIn([option = "", ...others]: readonly string[]): OwnQuestion | undefined {
  const own = option.replaceAll(AROUND, "");
  if (own === "" || own.length > LONGEST || holdsOdd(option)) return undefined;
  const asks = lessChoose(own);
  if (asks === undefined || !isTopic(fold(asks))) return undefined;
  // What only the person answers stays theirs by the words of asking too.
  if (isSensitive({ name: own }) || isSensitive({ name: asks })) return undefined;
  const filled = others.filter((other) => other.trim() !== "");
  const isKnown = filled.length > 0 && !filled.some((one) => holdsOdd(one) || mayBeADate(one));
  return isKnown ? { option, asks } : undefined;
}
