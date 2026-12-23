// Whether a page says that an application arrived in a language of the tables in arrived-in/, for
// outcome.ts. arrived.ts reads English and Arabic. A false "applied" is worse than a missed one, so
// here a whole sentence must be one the table holds, and one that denies it anywhere ends it.
import { GERMANIC } from "./arrived-in/germanic.ts";
import { JOINED } from "./arrived-in/joined.ts";
import { OTHERS } from "./arrived-in/others.ts";
import { ROMANCE } from "./arrived-in/romance.ts";
import { SLAVIC } from "./arrived-in/slavic.ts";
import type { ArrivedWords } from "./arrived-in/words.ts";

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
  readonly alone: RegExp;
  readonly denies: RegExp;
  readonly not: RegExp | undefined;
  readonly got: RegExp | undefined;
}

// A greeting names the person in up to four words. A condition there is no name.
const NAMED = "((?: [\\p{L}\\p{M}]+){0,4})";
const NAMED_JOINED = "()[\\p{L}\\p{M}]{0,16}";
const CONDITION =
  /(?<!\p{L})(?:אם|כאשר|כש\p{L}*|לאחר|אחרי|לפני|ברגע|اگر|وقتی|هنگامی|زمانی|چنانچه|پس|بعد|قبلا|جب|پهلے|अगर|यदि|जब|बाद|पहले|যদি|যখন|পরে|আগে)(?![\p{L}\p{M}])|如果|若|当|當|一旦|之后|之後|以后|以後|以前|之前|ถ้า|หาก|เมื่อ|หลัง|ก่อน/u;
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
    alone: whole(of.alone),
    denies: words(of.denies),
    not: of.not === undefined ? undefined : words(of.not),
    got: of.got === undefined ? undefined : words(of.got),
  };
}

const TABLES: readonly Read[] = Object.values(ARRIVED_IN).map(readOf);

/** `text` as the table `of` reads it. */
function readBy({ of }: Read, text: string): string {
  const plain = folded(text);
  if (of.joined === true) return plain.replaceAll(" ", "");
  return of.cyrillic === true ? inLatin(plain) : plain;
}

/** A sentence of a page in its own letters, and whether it asks, so it tells nothing. */
interface Sentence {
  readonly raw: string;
  readonly asks: boolean;
}

// A Greek question ends in a mark that looks like a semicolon, and often is one.
const GREEK = /\p{Script=Greek}/u;

/** The sentences of `text`, ended by the marks of any writing. A line ends one too. */
const sentencesOf = (text: string): readonly Sentence[] =>
  [
    ...text.matchAll(/([^\n.!?؟:;؛。！？｡．：；।॥…\u037E]+)([\n.!?؟:;؛。！？｡．：；।॥…\u037E]*)/g),
  ].map(([, raw = "", mark = ""]) => ({
    raw: raw.trim(),
    asks: /[?؟？\u037E]/.test(mark) || (mark.startsWith(";") && GREEK.test(raw)),
  }));

// A name has a capital in each word, in a writing that has them, or is a small word of a family's.
const UNNAMED = /^(?!(?:van|von|der|den|de|del|di|da|dos|du|la|el|al|bin|ben|zu)$)\p{Ll}/u;

/** Whether `head`, the start of a sentence, only greets: a greeting, or one and a name. */
function onlyGreets(table: Read, head: string): boolean {
  const words = readBy(table, head);
  const greeting = table.greets?.exec(words) ?? null;
  if (greeting === null || CONDITION.test(words)) return false;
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

/** Whether `raw` denies that anything arrived, or names a step of hiring or a list, in `table`. */
function deniesIt(table: Read, raw: string): boolean {
  const { of, alone, denies, not, got } = table;
  const words = readBy(table, raw);
  return (
    alone.test(words) ||
    denies.test(of.joined === true ? joinedOf(raw) : words) ||
    (not?.test(words) === true && got?.test(words) === true)
  );
}

// "Schritt 2/3", "Etape 2 sur 3" or "2 از 3" alone on a line, in any language.
const OF_ALL =
  "/|of|von|van|av|af|sur|de|di|din|z|ze|zo|от|из|із|з|od|απο|από|מתוך|از|में से|এর|dari|daripada|trên|trong";
const STEP = new RegExp(
  `^(?:[\\p{L}\\p{M}]+[\\s:]+){0,2}(\\p{N}{1,2})\\s*(?:${OF_ALL})\\s*(\\p{N}{1,2})(?:\\s+[\\p{L}\\p{M}]+)?$`,
  "u",
);

/** Whether `raw` counts a step of a form. "24/7" and "2–3 Tage" do not. */
function isStep(raw: string): boolean {
  const [, at = "", last = ""] = STEP.exec(raw.normalize("NFKC").toLowerCase().trim()) ?? [];
  return at !== "" && (at.length < last.length || (at.length === last.length && at <= last));
}

/** The sentences of `after` that `before` did not show. */
function freshOf(before: string, after: string): readonly Sentence[] {
  const shown = new Set(sentencesOf(before).map(({ raw }) => folded(raw)));
  return sentencesOf(after).filter(({ raw }) => folded(raw) !== "" && !shown.has(folded(raw)));
}

// Persian and Urdu share most letters with Arabic, and words that mean something else in it.
const NOT_ARABIC = /[پچژگکیہۀەےںٹڈڑۓۂ]/u;
const ARABIC = /\p{Script=Arabic}/u;
const SHARED: ReadonlySet<ArrivedWords> = new Set([OTHERS.fa, OTHERS.ur]);

/**
 * Whether what `after` shows anew denies, in any language of the tables, that a form arrived. When
 * arrived.ts read the yes (`plain`), it also read the steps and what the page says in Arabic.
 */
export function deniedElsewhere(before: string, after: string, plain: boolean): boolean {
  return freshOf(before, after).some(({ raw }) => {
    if (!plain && isStep(raw)) return true;
    const arabic = plain && ARABIC.test(raw) && !NOT_ARABIC.test(raw);
    return TABLES.some((table) => !(arabic && SHARED.has(table.of)) && deniesIt(table, raw));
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

/** Whether a button named `name` only moves a form on, in a language of the tables. */
export const movesElsewhere = (name: string): boolean => named("moves", name);
