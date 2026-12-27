// Text as the language tables read it (languages/shape.ts): in small letters, with one form of
// each letter, no accents, no invisible marks and every script's digits as 0 to 9.

// Accents, Hebrew's points and Arabic's vowels. The vowel signs of India's scripts and of Thai are
// letters to their readers, so they stay.
const ACCENTS =
  /[\u093C\u09BC\u0300-\u036F\u0483-\u0487\u0591-\u05BD\u05BF-\u05C7\u064B-\u065F\u0670\u0640]/g;
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu;
// A letter carries no more than a few marks, and normalizing a pile of them takes a time that grows
// with its square.
const PILE = /([\p{M}\uFF9E\uFF9F]{4})[\p{M}\uFF9E\uFF9F]+/gu;
const LETTERS: ReadonlyMap<string, string> = new Map([
  ["ß", "ss"],
  ["æ", "ae"],
  ["œ", "oe"],
  ["ø", "o"],
  ["đ", "d"],
  ["ð", "d"],
  ["ł", "l"],
  ["ı", "i"],
  ["ς", "σ"],
  ["ə", "e"],
  ["ی", "ي"],
  ["ى", "ي"],
  ["ے", "ي"],
  ["ک", "ك"],
  ["ة", "ه"],
  ["ہ", "ه"],
  ["ھ", "ه"],
  ["ە", "ه"],
  ["ٱ", "ا"],
  // A Latin "i" in a Cyrillic word may stand for either (cyrillic-i.ts), and reads as the second.
  ["и", "і"],
  // Hebrew's letters as a word ends in them, which an ending after them changes.
  ["ך", "כ"],
  ["ם", "מ"],
  ["ן", "נ"],
  ["ף", "פ"],
  ["ץ", "צ"],
]);
const LETTER = new RegExp(`[${[...LETTERS.keys()].join("")}]`, "g");
// "No" with a raised "o" or a degree sign, as "Nº" and "N.°" are, and the sign that is both.
const NUMBER_SIGN = /(?<!\p{L})n\.? ?[º°]|№/giu;
// "No." and "N." as Spanish, French, Italian and Indonesian forms write it, and "#". "No" is also an
// answer, so it counts only before "of", as the one word before a short name, or as the last word.
const NUMBER_WORDS = [
  /^\s*no?\.?(?=\s+(?:de|del|della|dello|di|do|da|du|des|dela)\s)/iu,
  /^\s*no\.(?!\s*no\s)(?=\s*\p{L}+(?:\s+\p{L}+)?[\s:*]*$)/iu,
  /(?<=\p{L}\s+)no\.(?=[\s:*]*$)/iu,
  /(?<![\p{L}\p{N}.]\s*)n\.(?=\s*\p{L}{3})/iu,
  /#(?=\s*\p{L})|(?<=\p{L}\s+)#(?=[\s:*]*$)/u,
];
// What each of these holds, by which a text without any is passed over at once.
const MAY_SIGN = /[#º°№]|n\.|(?<![a-z])no?(?![a-z])/i;
/** `text` with each such sign as "nr". */
export const numberSigns = (text: string): string =>
  MAY_SIGN.test(text)
    ? NUMBER_WORDS.reduce(
        (read, word) => read.replace(word, " nr "),
        text.replaceAll(NUMBER_SIGN, " nr "),
      )
    : text;

const DIGIT = /(?![0-9])\p{Nd}/gu;

/** The digit `char` is, as Unicode keeps each script's ten digits in a row. */
function digitOf(char: string): string {
  const at = char.codePointAt(0) ?? 0;
  let zero = at;
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return String((at - zero) % 10);
}

/** `text` with the digits of every script as 0 to 9. */
export const plainDigits = (text: string): string => text.replaceAll(DIGIT, digitOf);

// Letters, digits and signs that have one form, so only their case changes.
const ONE_FORM = /^[ -~\n]*$/;
/** `text` in small letters with one form of each letter, its marks between words kept. */
const lettersOf = (text: string): string =>
  ONE_FORM.test(text)
    ? numberSigns(text).toLowerCase()
    : plainDigits(numberSigns(text.replaceAll(INVISIBLE, "").replaceAll(PILE, "$1")))
        .normalize("NFKD")
        .toLowerCase()
        .replaceAll(ACCENTS, "")
        .replaceAll(LETTER, (letter) => LETTERS.get(letter) ?? letter)
        .normalize("NFC");

const BETWEEN = /[^\p{L}\p{M}\p{N}]+/gu;
// A mark inside a word, as in "C.P.F.", "Geburts-Datum" and Hebrew's "ת״ז".
const INSIDE = /(?<=[\p{L}\p{M}\p{N}])[.'’"״׳\-‐‑/](?=[\p{L}\p{N}])/gu;

/** `text` as its words with one space between them. */
export const foldedWords = (text: string): string =>
  lettersOf(text).replaceAll(BETWEEN, " ").trim();

/** A text the tables read, in the forms their phrases are found in. */
export interface Folded {
  /**
   * Its words, a space around each, then after a line's end the same with the marks inside words
   * left out, where it has any, so "C.P.F." reads both "c p f" and "cpf".
   */
  readonly spaced: string;
  /** Its words with nothing between them, as a language without spaces reads. */
  readonly squashed: string;
  /** Each of its words once, and all of them in one. */
  readonly words: readonly Letters[];
  readonly run: Letters;
  /** Whether it holds a letter that is not Latin. */
  readonly other: boolean;
}

/** Whether `text` holds a letter that is not Latin. */
export const holdsOther = (text: string): boolean => /(?!\p{sc=Latin})\p{L}/u.test(text);

const PAIR = /[^]{2}/g;

/** A word, and each letter in it and each two in a row, by which phrases are looked up in it. */
export interface Letters {
  readonly text: string;
  readonly pairs: () => ReadonlySet<string>;
}

function lettersIn(text: string): Letters {
  let pairs: ReadonlySet<string> | undefined;
  return {
    text,
    pairs: () => {
      pairs ??= new Set([
        ...text.split(""),
        ...(text.match(PAIR) ?? []),
        ...(text.slice(1).match(PAIR) ?? []),
      ]);
      return pairs;
    },
  };
}

/** The words of `spaced` as phrases are looked up in them (phrase-lookup.ts). */
export function foldedOf(spaced: string): Folded {
  const [first = ""] = spaced.split("\n", 1);
  const squashed = first.replaceAll(" ", "");
  const words = [...new Set(spaced.split(/[ \n]+/))].filter((word) => word !== "").map(lettersIn);
  return { spaced, squashed, words, run: lettersIn(squashed), other: holdsOther(squashed) };
}

// The guard asks several things of one text in a row, so the last is kept.
let last: { readonly text: string; readonly folded: Folded } | undefined;

export function fold(text: string): Folded {
  if (last?.text === text) return last.folded;
  const letters = lettersOf(text);
  const words = letters.replaceAll(BETWEEN, " ").trim();
  const whole = letters.replaceAll(INSIDE, "").replaceAll(BETWEEN, " ").trim();
  const folded = foldedOf(whole === words ? ` ${words} ` : ` ${words} \n ${whole} `);
  last = { text, folded };
  return folded;
}
