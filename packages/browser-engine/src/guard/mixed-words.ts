// Tells a word that forms of today write with Latin letters beside Japanese, Chinese, Korean or Hindi
// ones, as "Eメール", from one whose other letters stand in for Latin ones, for odd.ts. The owner
// chose on 2026-12-23 that the first is the agent's and the second the person's.
import { EAST_ASIAN } from "./readings.ts";

// A letter or mark of a script of its own, which a Common or an Inherited one is not.
const SCRIPTED = /[^\p{sc=Common}\p{sc=Inherited}]/u;

/** Whether `word` holds letters of no script but those of `letters`. */
export const holdsOnly = (word: string, letters: RegExp): boolean =>
  !SCRIPTED.test(word.replaceAll(letters, ""));

const WITH_EAST_ASIAN = new RegExp(`[\\p{sc=Latin}${EAST_ASIAN}]`, "gu");
// Every letter of a word that is not Latin, with the long mark "ー" and any others among them.
const OTHERS = /(?:(?!\p{sc=Latin})[\p{L}\p{M}])+/gu;
const MARKS = /\p{M}/gu;

// One such letter beside a Latin one may be read as a Latin one, and no list of those is whole. So
// one alone counts only where forms write it: the unit of a date after its letters or its number,
const UNIT = /^[年月日時时分秒년월일시분초]$/u;
const DATE = /(?<!\p{sc=Latin})(?:Y{1,4}|M{1,2}|D{1,2}|H{1,2}|S{1,2})$/iu;
// a word's ending or beginning, as in "Bank名" and "各URL",
const ENDING =
  /^[のをとやはがでに名用版型系級职職歴社語语証证可等番号號卡的은는이가을를의에도로와과란명용]$/u;
const BEGINNING = /^[各新前非全旧現现]$/u;
// and a word between two others, as in "NameとID", which may have two letters.
const BETWEEN =
  /^(?:[のとやはがで和或와과및]|及び|から|まで|より|など|との|では|には|以及|或者|또는|에서|으로|하고)$/u;
// Letters a person may take for a Latin one, a dash or nothing, of which a longer run holds one
// that is not: strokes and other plain shapes, a Hangul letter by itself, and Han that few read.
const PLAIN_SHAPES =
  /^[ロエㇿトㇳノメㇺナㇴレㇾニコヨリソンハㇵフクワムヌしくりこいつんひて一丨丶丿乀乁乙乚乛亅二十丁丅丄七八人入九口囗回工卜匚匸亡凵冂冖几巾内卩厂厶尸户己已巳彐廾卄廿甘丫干亍巨闩句呂吕王玉土士壬上于毛屯臣丌兀五互且旦占田白目んちとズアイ了刀又乂父乃门門卂丹升日曰阝乇千下长爪从肉册冊尺丂弓与匕山之ー\u1100-\u11FF\u3131-\u318E\uA960-\uA97F\uD7B0-\uD7FF\u3400-\u4DBF\u{20000}-\u{3FFFF}]+$/u;

// How much of a word before such letters tells a date, so a long word is read once.
const NEAR = 8;

/** Whether `run`, the letters of `word` from `at` that are not Latin, may stand in for Latin ones. */
function tricks(word: string, run: string, at: number, afterNumber: boolean): boolean {
  const letters = run.replaceAll(MARKS, "");
  const before = word.slice(Math.max(0, at - NEAR), at);
  const after = word.charAt(at + run.length);
  const dated = before === "" ? afterNumber : DATE.test(before);
  if (dated && UNIT.test(letters)) return false;
  const inside = before !== "" && after !== "";
  if ((inside || (after !== "" && afterNumber)) && BETWEEN.test(letters)) return false;
  const length = Array.from(letters).length;
  if (length > (inside ? 2 : 1)) return PLAIN_SHAPES.test(letters);
  return inside || !(before === "" ? BEGINNING : ENDING).test(letters);
}

const WITH_DEVANAGARI = /[\p{sc=Latin}\p{sc=Devanagari}]/gu;
// Hindi's letters stand on one side of the Latin ones, and more than one letter of them.
const HINDI_TRICKS =
  /\p{sc=Latin}\p{M}*\p{sc=Devanagari}[\p{sc=Devanagari}\p{M}]*\p{sc=Latin}|(?<=^|\p{sc=Latin}\p{M}*)\p{sc=Devanagari}\p{sc=Inherited}*(?=$|\p{sc=Latin})/u;

/**
 * Whether `word`, of Latin letters and others, is one a form of today writes so, as "Eメール" is.
 * `afterNumber` says that a digit stands before it, as before the word of "3年IT".
 */
export function mixesPlainly(word: string, afterNumber: boolean): boolean {
  const composed = word.normalize("NFC");
  if (holdsOnly(word, WITH_DEVANAGARI)) return !HINDI_TRICKS.test(composed);
  return (
    holdsOnly(word, WITH_EAST_ASIAN) &&
    ![...composed.matchAll(OTHERS)].some(({ 0: run, index }) =>
      tricks(composed, run, index, afterNumber),
    )
  );
}
