// A field whose words hold an odd character is the person's, whatever the words say, as the owner
// chose on 2026-12-15 (Question 74; ARCHITECTURE §4.4): such a character makes words read one way
// to a person and another to the guard.

import { type FieldWords, isSensitive } from "./sensitive.ts";

// A combining mark, or one of the two characters NFKC turns wholly into one.
const MARK = String.raw`[\p{M}\uFF9E\uFF9F]`;
// A letter carries no more than a few marks.
const PILE = new RegExp(`${MARK}{5}`, "u");
// A character no reader sees, as U+200C, U+2060, U+034F, a mark of direction, a variation
// selector, a Hangul filler or any control other than a tab or a line's end, one that only shapes
// the text around it, a line's or a paragraph's separator, or blank Braille, which draws as a space.
const UNSEEN = new RegExp(
  String.raw`(?![\t\n\r])[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}\p{Zl}\p{Zp}\u2800]`,
  "u",
);
// The tatweel, a vowel written apart from a letter, which NFKC turns into a space and the vowel,
// and the tail fragment, which Unicode counts as letters.
const APART = String.raw`[\u0640\uFC5E-\uFC63\uFE70\uFE72-\uFE74\uFE76\uFE78\uFE7A\uFE7C\uFE7E]`;
// An Arabic mark, digit or sign: a character Arabic writes that is no letter, as its vowels and the
// signs and digits Unicode gives no script of their own, or one of those above, but the comma,
// semicolon and question mark, which an English label may end with.
const ARABIC = String.raw`(?:(?![\u060C\u061B\u061F\p{L}])\p{scx=Arabic}|${APART})`;
const BESIDE_LATIN = new RegExp(
  String.raw`\p{sc=Latin}${MARK}*${ARABIC}|${ARABIC}${MARK}*\p{sc=Latin}`,
  "u",
);
// Signs Arabic writes, digits and tatweels, as its commas, with the marks on them, which no Latin
// word holds. A sign here is no mark, so each character of the run is read one way only.
const INSIDE_LATIN = new RegExp(
  String.raw`\p{sc=Latin}${MARK}*(?:(?:(?![\p{M}\p{L}])\p{scx=Arabic}|${APART})${MARK}*)+\p{sc=Latin}`,
  "u",
);
const LATIN = /\p{sc=Latin}/u;

/**
 * Whether `text` holds a pile of marks, an unseen character, an Arabic mark, digit or sign beside a
 * Latin letter, or a sign Arabic writes inside a Latin word.
 */
const oddIn = (text: string): boolean =>
  PILE.test(text) || UNSEEN.test(text) || BESIDE_LATIN.test(text) || INSIDE_LATIN.test(text);

/**
 * `text` with each character NFKC writes with a Latin letter written as that, so a vowel written
 * apart, which NFKC parts from its word with a space, stays beside the letter, as in "Car𝐝" and
 * U+FE76, or "№" and U+FE76.
 */
const latinOf = (text: string): string =>
  Array.from(text, (char) => {
    const plain = char.normalize("NFKC");
    return LATIN.test(plain) ? plain : char;
  }).join("");

/**
 * Whether `text` holds an odd character as the page wrote it, in the form NFKC gives it, as
 * "𝐈𝐁" reads "IB", or with its letters NFKC makes Latin written so. A pile is found first, as NFKC
 * takes a time that grows with a pile's square.
 */
export const holdsOdd = (text: string): boolean =>
  oddIn(text) || oddIn(text.normalize("NFKC")) || oddIn(latinOf(text));

/** A field's words, with the words its page wrote for it when the guard read them there. */
export interface OddWords extends FieldWords {
  /**
   * The words the page wrote for the field, its labels and its groups, before Playwright's read
   * runs their spaces together, drops U+200B and U+00AD, and leaves out a name past 900
   * characters, or `unread` when the page kept them from the guard.
   */
  readonly written?: readonly string[] | "unread";
}

/** Whether a name, the placeholder, a group's name or the words the page wrote for `field` hold an odd character, or the page kept those words from the guard. */
const oddWords = ({ name, placeholder, groups = [], written = [] }: OddWords): boolean =>
  written === "unread" || [name, placeholder ?? "", ...groups, ...written].some(holdsOdd);

/** Whether only the person fills `field`: its words hold an odd character, or the guard reads them as such a field's. */
export const isPersonsField = (field: OddWords): boolean => oddWords(field) || isSensitive(field);
