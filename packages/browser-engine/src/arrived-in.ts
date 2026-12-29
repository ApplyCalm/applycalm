// Whether a page says that an application arrived in a language of the tables in arrived-in/, for
// outcome.ts. arrived.ts reads English and Arabic. A false "applied" is worse than a missed one, so
// here a whole sentence must be one the table holds, and one that denies it anywhere ends it.
import { isAsked, partsOf, quotedOf } from "./arrived.ts";
import { GERMANIC } from "./arrived-in/germanic.ts";
import { ENGLISH_ARABIC, goesOnBy, type Leads } from "./arrived-in/goes-on.ts";
import { JOINED } from "./arrived-in/joined.ts";
import { OTHERS } from "./arrived-in/others.ts";
import { ROMANCE } from "./arrived-in/romance.ts";
import { SLAVIC } from "./arrived-in/slavic.ts";
import { isStep } from "./arrived-in/steps.ts";
import type { ArrivedWords } from "./arrived-in/words.ts";
import { wordsOf } from "./guard/words.ts";

export const ARRIVED_IN: Readonly<Record<string, ArrivedWords>> = {
  ...GERMANIC,
  ...ROMANCE,
  ...SLAVIC,
  ...OTHERS,
  ...JOINED,
};

// Letters a keyboard or a page writes in more than one way, each with the one the tables are read
// in: Turkish and Russian ones, and those Persian and Urdu share with Arabic.
const ONE_FORM: Readonly<Record<string, string>> = Object.fromEntries(
  ["ıi", "ςσ", "ёе", "يی", "ىی", "كک", "أا", "إا", "ؤو", "ةه", "ۀه", "ہه", "ۃه"].map((pair) => [
    pair.slice(0, 1),
    pair.slice(1),
  ]),
);
const OTHER_FORMS = new RegExp(`[${Object.keys(ONE_FORM).join("")}]`, "g");
// A capital Greek word drops its accents. The vowel marks of Hebrew and Arabic come and go too.
const GREEK_ACCENT = /(?<=\p{Script=Greek}\p{M}*)[\u0300-\u0345]/gu;
const VOWEL_MARKS = /[\u0307\u0591-\u05C7\u064B-\u065F\u0670]/g;

/** `text` with one form of each letter, in the case it has. */
const lettersOf = (text: string): string =>
  text
    .normalize("NFKC")
    .normalize("NFD")
    .replaceAll(GREEK_ACCENT, "")
    .normalize("NFC")
    .replaceAll(VOWEL_MARKS, "")
    .replaceAll(OTHER_FORMS, (letter) => ONE_FORM[letter] ?? letter);

const smallOf = (text: string): string =>
  lettersOf(
    text
      .replaceAll("\u200C", " ")
      .replaceAll(/\p{Cf}/gu, "")
      .toLowerCase(),
  );

/** `text` as the tables are read: small letters, words parted by one space, and no other mark. */
export const folded = (text: string): string =>
  smallOf(text)
    .replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

/** The same with no space, and with the commas and strokes that part a sentence or count a step. */
const joinedOf = (text: string): string =>
  smallOf(text)
    .replaceAll("、", ",")
    .replaceAll(/[^\p{L}\p{M}\p{N},/]+/gu, "");

const CYRILLIC = "а б в г д ђ е ж з и ј к л љ м н њ о п р с т ћ у ф х ц ч џ ш".split(" ");
const LATIN = "a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š".split(" ");
const IN_LATIN = new Map(CYRILLIC.map((letter, at) => [letter, LATIN[at] ?? letter]));
const inLatin = (text: string) => text.replace(/\p{L}/gu, (one) => IN_LATIN.get(one) ?? one);

/** The patterns of a table, built once. */
interface Read {
  readonly of: ArrivedWords;
  readonly says: RegExp;
  readonly greets: RegExp | undefined;
  readonly sends: RegExp;
  readonly applies: RegExp;
  readonly moves: RegExp;
  readonly leads: Leads;
  readonly alone: RegExp;
  readonly denies: RegExp;
  readonly trouble: RegExp;
  readonly stillSends: RegExp;
  readonly mayCome: RegExp;
  readonly mayEnd: RegExp | undefined;
  readonly not: RegExp | undefined;
  readonly got: RegExp | undefined;
}

// A greeting names the person in up to four words.
const NAMED = "((?: [\\p{L}\\p{M}]+){0,4})";
const NAMED_JOINED = "()[\\p{L}\\p{M}]{0,16}";
// Words that make a condition, a time or a cause of what follows, so it is no name. A writing with
// no capital letters shows a name by nothing else, so in doubt a word stands here.
const NO_NAME =
  "אם|עם|כאשר|כש\\p{L}*|לאחר|אחרי|לפני|ברגע|בסיום|בתום|במידה|עד|רק|כדי|על|את|של|מרגע|מיד|اگر|با|وقتی|هنگام\\p{L}*|زمان\\p{L}*|چنانچه|پس|بعد|قبل|قبلا|تا|در|از|برای|بدون|چون|به|که|را|محض|جب|پہلے|کے|کی|کو|سے|پر|تک|میں|نے|لیے|بغیر|अगर|यदि|जब|बाद|पहले|के|की|को|से|पर|में|तक|ने|लिए|बिना|साथ|যদি|যখন|পর|পরে|আগে|হলে|করলে|পেলে|দিলে|সঙ্গে|সাথে|থেকে|জন্য|ছাড়া|দিয়ে";
const NO_NAME_JOINED =
  "如果|如您|如你|若|当|當|一旦|后|後|前|时|時|等|待|经|經|请|請|收到|已|未|并|並|随|隨|凭|憑|邮|郵|ถ้า|หาก|เมื่อ|หลัง|ก่อน|พอ|ตอน|ขณะ|ได้รับ|แล้ว|จาก|กับ|โดย|ด้วย";
// A name of a few words after "at", each with a capital letter, which only the page's own text has.
const AT_NAME =
  "(?: (?:\\p{Lu}[\\p{L}\\p{M}]*|&|und|and|et|y|e|og|och|en|i|de|der|von|van|di)){1,6}";

const whole = (source: string) => new RegExp(`^(?:${lettersOf(source)})$`, "u");

function readOf(of: ArrivedWords): Read {
  const words = (source: string) =>
    new RegExp(
      of.joined === true
        ? `(?:${lettersOf(source)})`
        : `(?<![\\p{L}\\p{M}\\p{N}])(?:${lettersOf(source)})(?![\\p{L}\\p{M}\\p{N}])`,
      "u",
    );
  const gap = of.joined === true ? "" : " ";
  const names = of.joined === true ? NAMED_JOINED : NAMED;
  return {
    of,
    says: whole(`(?:(?:${of.leads})${gap}){0,2}(?:${of.says})`),
    greets: of.greets === undefined ? undefined : whole(`(?:${of.greets})${names}`),
    sends: whole(of.sends),
    applies: whole(of.applies),
    moves: whole(of.moves),
    leads: goesOnBy(
      {
        ...(of.goes === undefined ? {} : { goes: lettersOf(of.goes) }),
        ...(of.goesLast === undefined ? {} : { goesLast: lettersOf(of.goesLast) }),
        to: lettersOf(of.to),
        ends: lettersOf(of.ends),
      },
      gap,
    ),
    alone: whole(of.alone),
    denies: words(of.denies),
    trouble: new RegExp(words(of.trouble), "gu"),
    stillSends: words(of.stillSends),
    mayCome: words(of.mayCome),
    mayEnd: of.mayEnd === undefined ? undefined : new RegExp(`^(?:${lettersOf(of.mayEnd)})`, "u"),
    not: of.not === undefined ? undefined : words(of.not),
    got: of.got === undefined ? undefined : words(of.got),
  };
}

const NAMELESS = new RegExp(
  `(?<![\\p{L}\\p{M}])(?:${lettersOf(NO_NAME)})(?![\\p{L}\\p{M}])|${lettersOf(NO_NAME_JOINED)}`,
  "u",
);

const TABLES: readonly Read[] = Object.values(ARRIVED_IN).map(readOf);

/** `text` as the table `of` reads it. */
const readBy = (table: Read, text: string): string => readPlain(table, folded(text));

/** The same of a text whose letters are `folded` already. */
function readPlain({ of }: Read, plain: string): string {
  if (of.joined === true) return plain.replaceAll(" ", "");
  return of.cyrillic === true ? inLatin(plain) : plain;
}

/** A sentence of a page in its own letters, and whether it asks, so it tells nothing. */
interface Sentence {
  readonly raw: string;
  readonly asks: boolean;
  /** What stands before it with a colon, as in "Reference: 12/34". */
  readonly label: string;
}

// A Greek question ends in a mark that looks like a semicolon, and often is one.
const GREEK = /\p{Script=Greek}/u;

/** The sentences of `text`, ended by the marks of any writing. A line ends one too. */
function sentencesOf(text: string): readonly Sentence[] {
  const parts = [
    ...text.matchAll(
      /((?:[^\n.!?؟:;؛۔。！？｡．：；।॥…﹖\u037E]|(?<=\p{N})[.．](?=\p{N}))+)([\n.!?؟:;؛۔。！？｡．：；।॥…﹖\u037E]*)/gu,
    ),
  ].map(([, raw = "", mark = ""]) => ({
    raw: raw.trim(),
    labels: /^[:：]$/.test(mark),
    asks: isAsked(mark) || mark.includes("\u037E") || (mark.startsWith(";") && GREEK.test(raw)),
  }));
  const quoted = quotedOf(parts);
  return parts.map(({ raw, asks }, at) => {
    const before = parts[at - 1];
    const label = before?.labels === true ? before.raw : "";
    return { raw, asks: asks || quoted[at] === true, label };
  });
}

// A name has a capital in each word, in a writing that has them, or is a small word of a family's.
const UNNAMED = /^(?!(?:van|von|der|den|de|del|di|da|dos|du|la|el|al|bin|ben|zu)$)\p{Ll}/u;

/** Whether `head`, the start of a sentence, only greets: a greeting, or one and a name. */
function onlyGreets(table: Read, head: string): boolean {
  const words = readBy(table, head);
  const greeting = table.greets?.exec(words) ?? null;
  if (greeting === null || NAMELESS.test(words)) return false;
  // With no capital letters, words after a comma of their own may say anything.
  if (/[,:،、，：]/u.test(head) && !/\p{Lu}/u.test(head)) return false;
  const count = (greeting[1] ?? "").split(" ").length - 1;
  return (
    count === 0 ||
    !head
      .split(/\s+/)
      .slice(-count)
      .some((word) => UNNAMED.test(word))
  );
}

/** `raw`, and what is left of it after a greeting that a comma or a colon ends, as "Hallo Rana,". */
function ungreeted(table: Read, raw: string): readonly string[] {
  // The name may have a comma of its own, as in "Hallo, Rana, ...".
  const ends = [...raw.matchAll(/[,:،、，：]/gu)].slice(0, 2).map(({ index }) => index);
  const greeted = ends.filter((end) => onlyGreets(table, raw.slice(0, end).trim()));
  return [raw, ...greeted.map((end) => raw.slice(end + 1))];
}

/** Whether `raw` is a sentence of `table` that says it, with the names a page puts around it. */
function saysIt(table: Read, raw: string): boolean {
  const { at } = table.of;
  return ungreeted(table, raw.normalize("NFC")).some((said) => {
    if (table.says.test(readBy(table, said))) return true;
    if (at === undefined) return false;
    const tail = new RegExp(` (?:${at})${AT_NAME}$`, "u").exec(said);
    return tail !== null && table.says.test(readBy(table, said.slice(0, tail.index)));
  });
}

/** A sentence as every table reads it, its letters `folded` once. */
interface Told {
  readonly plain: string;
  /** What stands between its commas and dashes. */
  readonly parts: readonly string[];
  readonly joined: string;
  readonly asks: boolean;
}

const toldIn = (raw: string, asks: boolean): Told => ({
  plain: folded(raw),
  parts: partsOf(raw).map(folded),
  joined: joinedOf(raw),
  asks,
});

/** Whether `words`, one part of a sentence, tell in `table` of trouble that came. */
const troubled = (table: Read, words: string): boolean =>
  [...words.matchAll(table.trouble)].some(({ index, 0: found }) => {
    const end = index + found.length;
    // A condition after the trouble is one for something else, as "if you need help".
    const mayCome =
      table.mayCome.test(words.slice(0, end)) || table.mayEnd?.test(words.slice(end)) === true;
    return !mayCome;
  });

/** Whether what is `told` denies that anything arrived, or names a step or a list, in `table`. */
function deniesIt(table: Read, { plain, parts, joined, asks }: Told): boolean {
  const { of, alone, denies, stillSends, not, got } = table;
  const words = readPlain(table, plain);
  const read = parts.map((part) => readPlain(table, part));
  return (
    alone.test(words) ||
    denies.test(of.joined === true ? joined : words) ||
    (!asks && [words, ...read].some((part) => stillSends.test(part))) ||
    // What stands before the last comma of a question is told, not asked.
    read.slice(0, asks ? -1 : undefined).some((part) => troubled(table, part)) ||
    (not?.test(words) === true && got?.test(words) === true)
  );
}

/** The sentences of `after` that `before` did not show. */
function freshOf(before: string, after: string): readonly Sentence[] {
  const shown = new Set(sentencesOf(before).map(({ raw }) => folded(raw)));
  return sentencesOf(after).filter(({ raw }) => folded(raw) !== "" && !shown.has(folded(raw)));
}

// Words of a denial in another language that are ordinary ones in English, in an English sentence or
// alone on a line. arrived.ts judges what English says, and "invalid" stays a denial in both.
const ALSO_ENGLISH = /\b(?:error|expiration|in concept)\b/g;
const IN_ENGLISH =
  /\b(?:the|and|of|to|for|from|with|your|you|we|our|us|it|are|was|been|this|that|any|if|at|by|please|date|report)\b/;
const ENGLISH_LINE = /^(?:contract|proposition|candidature)$/;

/** `raw` without the English words that another language reads as a denial. */
function lessEnglish(raw: string): string {
  const words = folded(raw);
  if (ENGLISH_LINE.test(words)) return "";
  return IN_ENGLISH.test(words) ? words.replaceAll(ALSO_ENGLISH, " ") : raw;
}

// Persian and Urdu share most letters with Arabic, and words that mean something else in it.
const NOT_ARABIC = /[پچژگکیہۀەےںٹڈڑۓۂ]/u;
const ARABIC = /\p{Script=Arabic}/u;
const SHARED: ReadonlySet<ArrivedWords> = new Set([OTHERS.fa, OTHERS.ur]);

/**
 * Whether what `after` shows anew denies, in any language of the tables, that a form arrived. When
 * arrived.ts read the yes (`plain`), it also read what the page says in English and Arabic.
 */
export function deniedElsewhere(before: string, after: string, plain: boolean): boolean {
  return freshOf(before, after).some(({ raw, asks, label }) => {
    if (isStep(raw, label)) return true;
    const arabic = plain && ARABIC.test(raw) && !NOT_ARABIC.test(raw);
    const told = toldIn(plain ? lessEnglish(raw) : raw, asks);
    return TABLES.some((table) => !(arabic && SHARED.has(table.of)) && deniesIt(table, told));
  });
}

/** Whether what `after` shows anew says plainly, in a language of the tables, that a form arrived. */
export const arrivedElsewhere = (before: string, after: string): boolean =>
  freshOf(before, after).some(
    ({ raw, asks }) => !asks && TABLES.some((table) => saysIt(table, raw)),
  );

const named = (kind: "sends" | "applies" | "moves", name: string): boolean =>
  TABLES.some((table) => table[kind].test(readBy(table, name)));

/** Whether a button named `name` sends a whole form, in a language of the tables. */
export const sendsElsewhere = (name: string): boolean => named("sends", name);

/** The same of a button that applies, as "Jetzt bewerben" does. A page of thanks may keep one. */
export const appliesElsewhere = (name: string): boolean => named("applies", name);

/**
 * Whether a button named `name` goes on to a part of the form, in any language. Two languages may
 * share the word for it, so a place that ends the form in one of them ends it.
 */
function goesOn(name: string): boolean {
  const words = wordsOf(name).join(" ");
  const led = [
    ...ENGLISH_ARABIC.map((leads) => leads(words)),
    ...TABLES.map((table) => table.leads(readBy(table, name))),
  ];
  return led.includes("on") && !led.includes("ends");
}

/** Whether a button named `name` only moves a form on, as "Next", "Next: Test" and "To the test". */
export const movesElsewhere = (name: string): boolean =>
  named("moves", name) || named("moves", name.split(/[:：]/)[0] ?? "") || goesOn(name);
