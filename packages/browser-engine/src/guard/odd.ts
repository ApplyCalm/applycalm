// A field whose words hold an odd character is the person's, whatever the words say, as the owner
// chose on 2026-12-15 (Question 74; ARCHITECTURE §4.4): such a character makes words read one way
// to a person and another to the guard. A word of two scripts, a phonetic letter and an odd mark
// on an Arabic letter are odd too, as the owner chose for Questions 95 to 97. Latin letters beside
// Japanese, Chinese, Korean or Hindi ones, and a joiner inside a Persian or Hindi word, are not, as
// the owner chose on 2026-12-23. Nor is Azerbaijani's "ə" (schwa.ts).

import { withCyrillicI } from "./cyrillic-i.ts";
import { holdsOnly, mixesPlainly } from "./mixed-words.ts";
import { asksAName, nameAsOn } from "./name-as-on.ts";
import { mayName } from "./private-words.ts";
import { JOINED, MOST_JOINERS } from "./readings.ts";
import { hidesAWord } from "./schwa.ts";
import { type FieldWords, isSensitive, isShortName, namesADocument } from "./sensitive.ts";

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
// A letter or spacing modifier of the IPA, phonetic, and Latin Extended-D and -E blocks, as the
// small capital P, IPA's alpha or U+02BB, which a person reads as a plain letter or an apostrophe,
// and the turned E of Pan-Nigerian, which draws as an "ə" does. U+0259 is a letter of Azerbaijani's.
const PHONETIC = /[\u018E\u01DD\u0250-\u0258\u025A-\u02FF\u1D00-\u1DBF\uA720-\uA7FF\uAB30-\uAB6F]/u;
// Arabic's vowels, shadda, hamza and madda, the marks its words carry.
const VOWELS = String.raw`[\u064B-\u065F\u0670]`;
// A mark Arabic writes past those, as the Quran's, anywhere, or another script's mark on an Arabic
// letter, which a person reads past and the guard's words do not.
const ARABIC_MARK = new RegExp(
  String.raw`(?!${VOWELS})(?=${MARK})\p{scx=Arabic}|(?=\p{scx=Arabic})\p{L}${VOWELS}*(?!${VOWELS})${MARK}`,
  "u",
);
// The letters a word may hold together, after the mixed scripts of Unicode's UTS #39: Latin with
// Arabic, which keep Question 74's rule, and Han with kana and Hangul, as Japanese and Korean write
// them. Letters of two scripts this list leaves out read as one.
const SCRIPTS = [
  /[\p{sc=Latin}\p{sc=Arabic}]/gu,
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Bopomofo}]/gu,
  /\p{sc=Greek}/gu,
  /\p{sc=Cyrillic}/gu,
  /\p{sc=Armenian}/gu,
  /\p{sc=Georgian}/gu,
  /\p{sc=Cherokee}/gu,
  /\p{sc=Coptic}/gu,
  /\p{sc=Lisu}/gu,
  /\p{sc=Canadian_Aboriginal}/gu,
  /\p{sc=Tifinagh}/gu,
  /\p{sc=Hebrew}/gu,
  /\p{sc=Syriac}/gu,
  /\p{sc=Thaana}/gu,
  /\p{sc=Nko}/gu,
  /\p{sc=Adlam}/gu,
  /\p{sc=Osage}/gu,
  /\p{sc=Vai}/gu,
  /\p{sc=Old_Italic}/gu,
  /\p{sc=Gothic}/gu,
  /\p{sc=Deseret}/gu,
  /\p{sc=Runic}/gu,
  /\p{sc=Glagolitic}/gu,
  /\p{sc=Ethiopic}/gu,
  /\p{sc=Devanagari}/gu,
  /\p{sc=Thai}/gu,
];
const WORD = /[\p{L}\p{M}]+/gu;
/** Whether a word of `text` holds letters of two scripts that SCRIPTS does not let go together, nor `plainly`. */
const mixesScripts = (text: string, plainly: typeof mixesPlainly): boolean =>
  [...text.matchAll(WORD)].some(({ 0: word, index }) => {
    const script = SCRIPTS.find((letters) => word.search(letters) !== -1);
    if (script === undefined || holdsOnly(word, script)) return false;
    return !plainly(word, /\p{N}/u.test(text.charAt(index - 1)));
  });

// A word with more joiners than this is no word, and the guard reads each of them both ways.
const MANY_JOINED = new RegExp(
  String.raw`(?<![\p{L}\p{M}])(?:[\p{L}\p{M}]+[\u200C\u200D]){${String(MOST_JOINERS + 1)}}`,
  "u",
);

/**
 * Whether `text` holds a pile of marks, an unseen character, an Arabic mark, digit or sign beside a
 * Latin letter, a sign Arabic writes inside a Latin word, a phonetic letter, an "ə" that hides a
 * private word, an odd mark of Arabic's
 * or a word of two scripts, but no joiner a script writes inside words, nor a word of Latin letters
 * and Japanese, Chinese, Korean or Hindi ones.
 */
const oddIn = (text: string): boolean =>
  PILE.test(text) ||
  MANY_JOINED.test(text) ||
  UNSEEN.test(text.replaceAll(JOINED, "")) ||
  BESIDE_LATIN.test(text) ||
  INSIDE_LATIN.test(text) ||
  PHONETIC.test(text) ||
  hidesAWord(text) ||
  ARABIC_MARK.test(text) ||
  mixesScripts(text, mixesPlainly);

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

// ASCII but its controls, none of which any rule above takes for odd, so most words are read once.
const PLAIN = /^[\t\n\r -~]*$/;

/**
 * Whether `text` holds an odd character as the page wrote it, in the form NFKC gives it, as
 * "𝐈𝐁" reads "IB", or with its letters NFKC makes Latin written so. A pile is found first, as NFKC
 * takes a time that grows with a pile's square.
 */
export const holdsOdd = (text: string): boolean =>
  !PLAIN.test(text) && (oddIn(text) || oddIn(text.normalize("NFKC")) || oddIn(latinOf(text)));

/**
 * Whether the name of a button that gives an answer holds an odd character or a word of two scripts,
 * of whose letters one may stand in for a Latin one. It is pressed as any button is.
 */
export const oddOnAnAnswer = (name: string): boolean =>
  holdsOdd(name) || [name, name.normalize("NFKC")].some((text) => mixesScripts(text, () => false));

/**
 * Whether the name of a button the agent would press holds an odd character, or a joiner or a word
 * of two scripts, which only a field's words may hold.
 */
export const oddOnAButton = (name: string): boolean =>
  oddOnAnAnswer(name) || [name, name.normalize("NFKC")].some((text) => text.search(JOINED) !== -1);

/**
 * Whether a question to the person holds an odd character, or a joiner or a word of two scripts in
 * words that may ask for what only they give, though the guard finds none it knows in them.
 */
export const oddToAsk = (text: string): boolean =>
  holdsOdd(text) || (oddOnAButton(text) && mayName(text));

/** A field's words, with the words its page wrote for it when the guard read them there. */
export interface OddWords extends FieldWords {
  /**
   * The words the page wrote for the field, its labels and its groups, before Playwright's read
   * runs their spaces together, drops U+200B and U+00AD, and leaves out a name past 900
   * characters, or `unread` when the page kept them from the guard.
   */
  readonly written?: readonly string[] | "unread";
  /** The words the read shows beside a field whose own name they do not hold. */
  readonly beside?: string;
  /** The words over the group of a field that names only a part, as "Number", which name an ID. */
  readonly under?: string;
  /** The words inside a list with no name, which may be its name. */
  readonly inside?: readonly string[];
}

/** Whether a name, the placeholder, a group's name or the words the page wrote for `field` hold an odd character, or the page kept those words from the guard. */
const oddWords = ({ name, placeholder, groups = [], written = [] }: OddWords): boolean =>
  written === "unread" || [name, placeholder ?? "", ...groups, ...written].some(holdsOdd);

// The roles of a field and of a choice in one, whose words are read with a Cyrillic "і" for a Latin one.
const FIELD_ROLES = new Set(
  "checkbox combobox listbox option radio searchbox slider spinbutton switch textbox".split(" "),
);

/** `field` with its words' Latin "i" as the Cyrillic letter (cyrillic-i.ts), but not a button's. */
function inOneScript(field: OddWords): OddWords {
  const { name, placeholder, groups, written, beside, role = "", tag } = field;
  if (!FIELD_ROLES.has(role) || tag?.toLowerCase() === "button") return field;
  return {
    ...field,
    name: withCyrillicI(name),
    ...(placeholder === undefined ? {} : { placeholder: withCyrillicI(placeholder) }),
    ...(groups === undefined ? {} : { groups: groups.map(withCyrillicI) }),
    ...(beside === undefined ? {} : { beside: withCyrillicI(beside) }),
    ...(written === undefined || written === "unread"
      ? {}
      : { written: written.map(withCyrillicI) }),
  };
}

const evenly = (words: string): string => withCyrillicI(words).replaceAll(/\s+/g, " ").trim();
/** Whether `placeholder` says what `name` does, whichever spaces stand between the words of each. */
const saysTheSame = (placeholder: string | undefined, name: string): boolean =>
  placeholder !== undefined && evenly(placeholder) === evenly(name);

/** Whether the words around a box may ask for a name: those beside it do, and no group asks for a number or a date. */
const mayAskAName = ({ beside, groups = [] }: OddWords): boolean =>
  (beside === undefined || asksAName(withCyrillicI(beside))) &&
  groups.every((group) => !isShortName(group) || asksAName(group));

/**
 * `field` as the guard reads its words: a text box for a name as it is on an ID asks for the name
 * alone, unless a group around it or the words beside it name a document. One that its placeholder
 * names does so only where the words around it may ask for a name.
 */
export function lessTheId<Field extends OddWords>(field: Field): Field {
  const { name, role, tag = "input", type = "text", groups = [], placeholder, beside = "" } = field;
  const isTextBox = role === "textbox" && /^(?:input|textarea)$/i.test(tag) && /^text$/i.test(type);
  if (!isTextBox || [...groups, beside].some(namesADocument)) return field;
  const inside = saysTheSame(placeholder, name);
  if (inside && !mayAskAName(field)) return field;
  const asked = nameAsOn(withCyrillicI(name));
  if (asked === undefined) return field;
  return { ...field, name: asked, ...(inside ? { placeholder: asked } : {}) };
}

/**
 * Whether the words inside a list with no name, each or all of them, ask for what only the person
 * gives. Beside words that ask, they may be the answer it shows, as "Bank" is of an industry.
 */
function insideAsks({ inside = [], beside, ...field }: OddWords): boolean {
  if (inside.length === 0) return false;
  const words = [...new Set([...inside, inside.join(" ")])].map(withCyrillicI);
  if (beside === undefined) return words.some((name) => isSensitive({ ...field, name }));
  const groups = [...(field.groups ?? []), beside];
  return words.some(
    (name) =>
      isSensitive({ ...field, name, role: "option", groups }) ||
      (isShortName(name) && isSensitive({ ...field, name, groups })),
  );
}

/**
 * Whether only the person fills the field `shown`: its words hold an odd character, or the guard reads them,
 * or the words beside it in place of its name, or as a group's around a short one, as such a
 * field's, or it is a part of what the heading over its group names (heads.ts).
 */
export function isPersonsField(shown: OddWords): boolean {
  const field = inOneScript(shown);
  const read = lessTheId(field);
  if (field.under !== undefined || oddWords(field) || isSensitive(read)) return true;
  const { beside, groups = [], name } = field;
  if (insideAsks(read)) return true;
  if (beside === undefined) return false;
  if (holdsOdd(beside) || isSensitive({ ...read, name: beside })) return true;
  return isShortName(name) && isSensitive({ ...field, groups: [...groups, beside] });
}
