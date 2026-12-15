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
// An Arabic mark, digit or sign: an Arabic character that is no letter, the vowels and the
// superscript alef, which Unicode gives no script of their own, the tatweel, a vowel written apart
// from a letter, which NFKC turns into a space and the vowel, and the tail fragment.
const ARABIC = String.raw`(?:(?!\p{L})\p{sc=Arabic}|[\u064B-\u0655\u0670\u0640\uFC5E-\uFC63\uFE70\uFE72-\uFE74\uFE76\uFE78\uFE7A\uFE7C\uFE7E])`;
const BESIDE_LATIN = new RegExp(
  String.raw`\p{sc=Latin}${MARK}*${ARABIC}|${ARABIC}${MARK}*\p{sc=Latin}`,
  "u",
);
// A sign Arabic writes and no Latin word holds, as its comma, which an English label may end with.
const INSIDE_LATIN = new RegExp(
  String.raw`\p{sc=Latin}${MARK}*(?!\p{L})\p{scx=Arabic}${MARK}*\p{sc=Latin}`,
  "u",
);

/**
 * Whether `text` holds a pile of marks, an unseen character, an Arabic mark, digit or sign beside a
 * Latin letter, or a sign Arabic writes inside a Latin word.
 */
const oddIn = (text: string): boolean =>
  PILE.test(text) || UNSEEN.test(text) || BESIDE_LATIN.test(text) || INSIDE_LATIN.test(text);

/**
 * Whether `text` holds an odd character as the page wrote it or in the form NFKC gives it, as
 * "𝐈𝐁" reads "IB". A pile is found first, as NFKC takes a time that grows with a pile's square.
 */
const holdsOdd = (text: string): boolean => oddIn(text) || oddIn(text.normalize("NFKC"));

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
