// The question a list's first option asks, as "Select country of birth" does. A list with no name
// right after a birth date asks that, and not the birth date, as the owner chose on 2026-12-25.
// After an ID, and wherever this finds no question, it asks what the field before it does
// (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { asksToChoose, isPart, onlyHow } from "../answer-words.ts";
import { fold } from "./fold.ts";
import { isAsking, isBareDate, isBareNumber, isPartOfId } from "./id-parts.ts";
import { holdsOdd } from "./odd.ts";
import { UNSPACED } from "./private-words.ts";
import { isSensitive } from "./sensitive.ts";

// A longer option is a sentence.
const LONGEST = 80;
// The lines, stars and dots a page draws around such an option.
const AROUND = /^[\s\-–—_=*.…:<>[\]()|~]+|[\s\-–—_=*.…:<>[\]()|~]+$/gu;
// Words that say which option, and not what is asked, as "one" and "an item from the list" do.
const ANY_OPTION =
  /^(?:(?:please|here|below|above|from|in|of|the|this|your|my|our|a|an|any|one|option|options|item|items|value|values|answer|answers|choice|choices|entry|list|dropdown|menu|following|appropriate|applicable|something|it)(?: |$))+$/;
const ARTICLES = /^(?:(?:the|a|an|your|my)\s+)+/i;
const wordsOf = (text: string): readonly string[] => text.match(/[\p{L}\p{M}]+/gu) ?? [];

/** `text` without the words of asking it starts or ends with, or nothing where it has none. */
function lessChoose(text: string): string | undefined {
  if (!asksToChoose(text) || onlyHow(text)) return undefined;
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

/** Whether `asks` says which option, or names a part of a date or of an ID, in any of its words. */
function namesAPart(asks: string): boolean {
  const own = asks.replace(ARTICLES, "");
  return (
    ANY_OPTION.test(asks.toLowerCase()) ||
    onlyHow(asks) ||
    isAsking(fold(asks)) ||
    [asks, own].some((one) => isBareDate(one) || isBareNumber(one) || isPartOfId(one)) ||
    wordsOf(own).some(isPart)
  );
}

// The languages of the guard's tables, and the calendars and the names of months they also use.
const MONTHS_IN =
  "en ar ar-SY ar-MA ar-SA az bn bg zh hr cs da nl et fi fr de el he he-u-ca-hebrew hi hu id it ja ko lv lt ms nb fa fa-u-ca-gregory pl pt ro ru sr sr-Latn sk es sv th tr uk ur vi".split(
    " ",
  );
const plain = (word: string) => word.normalize("NFKC").toLowerCase();

/** Each word of a month's name, long or short, alone or beside a day. */
function monthWords(): ReadonlySet<string> {
  const days = Array.from({ length: 13 }, (_, at) => new Date(Date.UTC(2024, 0, 2 + at * 30)));
  const styles = (["long", "short"] as const).flatMap((month) => [
    { month, timeZone: "UTC" } as const,
    { month, day: "numeric", timeZone: "UTC" } as const,
  ]);
  const names = MONTHS_IN.flatMap((locale) =>
    styles.flatMap((style) => {
      const format = new Intl.DateTimeFormat(locale, style);
      return days.flatMap((day) =>
        format.formatToParts(day).flatMap(({ type, value }) => (type === "month" ? [value] : [])),
      );
    }),
  );
  return new Set(names.flatMap(wordsOf).map(plain));
}
let months: ReadonlySet<string> | undefined;

/** Whether `option` is a number, a month or a part of a date, as "12", "1 - May" and "1990年" are. */
function isOfADate(option: string): boolean {
  months ??= monthWords();
  const known = months;
  const words = wordsOf(option);
  if (words.length === 0) return /\p{N}/u.test(option);
  return words.every((word) => known.has(plain(word)) || isPart(word));
}

/** A list's first option, and what it asks, which the page is still asked about (own-question.ts). */
export interface OwnQuestion {
  readonly option: string;
  readonly asks: string;
}

/**
 * What the list of `options` asks by the first one, or nothing where that only says how to answer or
 * names a part of a date or an ID, or where half the others are parts of a date.
 */
export function questionIn([option = "", ...others]: readonly string[]): OwnQuestion | undefined {
  const own = option.replaceAll(AROUND, "");
  if (own === "" || own.length > LONGEST || holdsOdd(option)) return undefined;
  const asks = lessChoose(own);
  if (asks === undefined || !/\p{L}/u.test(asks) || namesAPart(asks)) return undefined;
  // What only the person answers stays theirs by the words of asking too.
  if (isSensitive({ name: own }) || isSensitive({ name: asks })) return undefined;
  const filled = others.filter((other) => other.trim() !== "");
  const ofADate = filled.filter(isOfADate).length;
  return filled.length === 0 || ofADate * 2 >= filled.length ? undefined : { option, asks };
}
