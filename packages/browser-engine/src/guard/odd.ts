// A field whose words hold an odd character inside or between words is the person's, whatever
// the words say, as the owner chose on 2026-12-15 (Question 74; ARCHITECTURE §4.4): such a
// character makes words read one way to a person and another to the guard.

import { type FieldWords, isSensitive } from "./sensitive.ts";

// A combining mark, or one of the two characters NFKC turns wholly into one.
const MARK = String.raw`[\p{M}\uFF9E\uFF9F]`;
// A letter carries no more than a few marks.
const PILE = new RegExp(`${MARK}{5}`, "u");
// A character no reader sees, as U+200C, U+2060, U+034F or a variation selector, or one that
// only shapes the text around it, as a mark of direction.
const UNSEEN = String.raw`[\p{Default_Ignorable_Code_Point}\p{Cf}]`;
const ANY_UNSEEN = new RegExp(UNSEEN, "u");
const MARK_AFTER_UNSEEN = new RegExp(`${UNSEEN}${MARK}`, "u");
// An Arabic mark, digit or sign: an Arabic character that is no letter, the vowels and the
// superscript alef, which Unicode gives no script of their own, and the tatweel.
const ARABIC = String.raw`(?:(?!\p{L})\p{sc=Arabic}|[\u064B-\u0655\u0670\u0640])`;
const BESIDE_LATIN = new RegExp(
  String.raw`\p{sc=Latin}${MARK}*${ARABIC}|${ARABIC}${MARK}*\p{sc=Latin}`,
  "u",
);
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** `text` from its first letter or digit to its last, where a character is inside or between words. */
function amongWords(text: string): string {
  const characters = Array.from(text);
  const first = characters.findIndex((character) => WORD_CHARACTER.test(character));
  const last = characters.findLastIndex((character) => WORD_CHARACTER.test(character));
  return first < 0 ? "" : characters.slice(first, last + 1).join("");
}

/** Whether `text` holds a pile of marks, a mark after an unseen character, one among its words, or an Arabic mark, digit or sign beside a Latin letter. */
const oddIn = (text: string): boolean =>
  PILE.test(text) ||
  MARK_AFTER_UNSEEN.test(text) ||
  ANY_UNSEEN.test(amongWords(text)) ||
  BESIDE_LATIN.test(text);

/**
 * Whether `text` holds an odd character as the page wrote it or in the form NFKC gives it, as
 * "𝐈𝐁" reads "IB". A pile is found first, as NFKC takes a time that grows with a pile's square.
 */
const holdsOdd = (text: string): boolean => oddIn(text) || oddIn(text.normalize("NFKC"));

/** Whether a name, the placeholder or a group's name of `field` holds an odd character. */
const oddWords = ({ name, placeholder, groups = [] }: FieldWords): boolean =>
  [name, placeholder ?? "", ...groups].some(holdsOdd);

/** Whether only the person fills `field`: its words hold an odd character, or the guard reads them as such a field's. */
export const isPersonsField = (field: FieldWords): boolean => oddWords(field) || isSensitive(field);
