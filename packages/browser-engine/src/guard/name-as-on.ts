// A name asked for as it is on an ID, as "Full name (as on ID card)" is, asks for the name and for
// nothing the ID says besides. So the agent fills it, as the owner chose on 2026-12-25, and an
// address, a birth name, a number and a date "as on the ID" stay the person's (ARCHITECTURE §4.4).
// Every word is one of the lists in name-as-on-words.ts, and one of no list leaves the field to the
// person. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { foldedWords } from "./fold.ts";
import { phrasesOf } from "./languages/shape.ts";
import {
  DOCUMENTS,
  NAMES,
  RUN_DOCUMENTS,
  RUN_NAMES,
  SAYS_AS_ON,
  type SaysAsOn,
} from "./name-as-on-words.ts";
import { UNSPACED } from "./private-words.ts";
import { isSensitive } from "./sensitive.ts";

const squashed = (words: string) => words.replaceAll(" ", "");
const phrases = (list: string | undefined, unspaced = false): ReadonlySet<string> =>
  new Set(phrasesOf(list).map((phrase) => (unspaced ? squashed : String)(foldedWords(phrase))));

const [SPACED_NAMES, UNSPACED_NAMES] = [
  phrases(NAMES.join(",")),
  phrases(RUN_NAMES.join(","), true),
];
// The Serbian for a tax number, which folds as the Ukrainian "ПІБ", a full name, does.
const isTaxNumber = (words: string): boolean =>
  words.normalize("NFKD").replaceAll(/\P{L}/gu, "").toLowerCase() === "пиб";
const isName = (words: string): boolean => {
  if (isTaxNumber(words)) return false;
  const folded = foldedWords(words);
  return SPACED_NAMES.has(folded) || UNSPACED_NAMES.has(squashed(folded));
};

/** The lists of a language that says "as on", with its documents. */
interface Lists {
  readonly unspaced: boolean;
  /** The words of the longest phrase of the lists, or its letters where the language has no spaces. */
  readonly longest: number;
  readonly lists: Readonly<
    Record<"as" | "shown" | "document" | "or" | "last" | "after", ReadonlySet<string>>
  >;
}
const [SPACED_DOCUMENTS, UNSPACED_DOCUMENTS] = [
  phrases(DOCUMENTS.join(",")),
  phrases(RUN_DOCUMENTS.join(","), true),
];
const listsOf = ({ as, shown, or, last, after, unspaced = false }: SaysAsOn): Lists => {
  const [asked, before, either, ends, told] = [as, shown, or, last, after].map((list) =>
    phrases(list, unspaced),
  );
  const none = new Set<string>();
  const lists = {
    as: asked ?? none,
    shown: before ?? none,
    document: unspaced ? UNSPACED_DOCUMENTS : SPACED_DOCUMENTS,
    or: either ?? none,
    last: ends ?? none,
    after: told ?? none,
  };
  const lengths = Object.values(lists)
    .flatMap((list) => [...list])
    .map((phrase) => (unspaced ? Array.from(phrase) : phrase.split(" ")).length);
  return { unspaced, longest: Math.max(...lengths), lists };
};
const LANGUAGES = SAYS_AS_ON.map(listsOf);

/** The words of a text, or its letters where its language puts no spaces between words. */
interface Pieces {
  readonly each: readonly string[];
  /** The places a hyphen joins to the piece before, which only one whole phrase may pass over. */
  readonly joined: ReadonlySet<number>;
}

// Anything but words, as a "/", a comma, a digit or "№" is, may join a second thing or number one.
const ONLY_WORDS = /^[\p{L}\p{M}\s'’-]+$/u;

function wordsIn(tail: string): Pieces | undefined {
  const each: string[] = [];
  const joined = new Set<number>();
  for (const word of tail.trim().split(/\s+/))
    for (const [at, part] of word.split("-").entries()) {
      const folded = foldedWords(part);
      if (folded === "") return undefined;
      if (at > 0) joined.add(each.length);
      each.push(...folded.split(" "));
    }
  return { each, joined };
}

const lettersIn = (tail: string): Pieces | undefined =>
  tail.includes("-")
    ? undefined
    : { each: Array.from(squashed(foldedWords(tail))), joined: new Set() };

/** The places that one of `list` ends at, from one of the places `from`. */
function past(
  from: ReadonlySet<number>,
  list: ReadonlySet<string>,
  pieces: Pieces,
  { unspaced, longest }: Lists,
) {
  const gap = unspaced ? "" : " ";
  const ends = new Set<number>();
  for (const start of from)
    for (let end = start + 1; end <= start + longest; end += 1) {
      if (end > pieces.each.length) break;
      const isWhole = !pieces.joined.has(start) && !pieces.joined.has(end);
      if (isWhole && list.has(pieces.each.slice(start, end).join(gap))) ends.add(end);
    }
  return ends;
}

/** Whether `pieces` say in one language, from their first to their last, that a thing is as on a document. */
function saysAsOn(pieces: Pieces, language: Lists): boolean {
  const { lists } = language;
  const step = (from: ReadonlySet<number>, list: ReadonlySet<string>) =>
    past(from, list, pieces, language);
  const some = (from: ReadonlySet<number>, list: ReadonlySet<string>) => {
    const all = new Set(from);
    for (const at of all) for (const end of step(new Set([at]), list)) all.add(end);
    return all;
  };
  const start = new Set([0]);
  const documents = step(
    some(lists.as.size === 0 ? start : step(start, lists.as), lists.shown),
    lists.document,
  );
  for (const at of documents)
    for (const end of step(some(step(new Set([at]), lists.or), lists.shown), lists.document))
      documents.add(end);
  const told = some(documents, lists.last);
  return (lists.after.size === 0 ? told : step(told, lists.after)).has(pieces.each.length);
}

/** Whether `tail` says that something is as on an identity document, and says nothing else. */
function isAsOn(tail: string): boolean {
  const said = tail.replace(/[\s.]+$/, "");
  if (!ONLY_WORDS.test(said)) return false;
  const [words, letters] = [wordsIn(said), lettersIn(said)];
  return LANGUAGES.some((language) => {
    const pieces = language.unspaced ? letters : words;
    return pieces !== undefined && saysAsOn(pieces, language);
  });
}

// A longer text is a sentence.
const LONGEST = 120;
// What a page puts at the end of a required field's name.
const END = /[\s*✱:：]/u;
// The agent may write any space when it says what a field asks.
const SPACE = /\s/u;
const IN_BRACKETS = /^([^()[\]（）［］]+)[([（［]([^()[\]（）［］]+)[)\]）］]$/u;

/** `text` without the marks at its end, looked at once each, as a page may put any number there. */
function lessEnd(text: string): string {
  let end = text.length;
  while (end > 0 && END.test(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end).trim();
}

/** The places `text` may end its first part at: each space, and each letter where a language has none. */
function* partsOf(text: string): Generator<readonly [head: string, tail: string]> {
  const bracketed = IN_BRACKETS.exec(text);
  if (bracketed !== null) yield [bracketed[1] ?? "", bracketed[2] ?? ""];
  if (/[()[\]（）［］]/u.test(text)) return;
  const isRun = UNSPACED.test(text);
  for (let at = 1; at < text.length; at += 1)
    if (isRun || SPACE.test(text.charAt(at))) yield [text.slice(0, at), text.slice(at)];
}

/** The name `text` asks for, as "Full name" is of "Full name (as on ID card)", or nothing for any other text. */
export function nameOnId(text: string): string | undefined {
  const words = lessEnd(text);
  if (words.length > LONGEST) return undefined;
  for (const [head, tail] of partsOf(words)) if (isName(head) && isAsOn(tail)) return head.trim();
  return undefined;
}

/** The name `text` asks for as on an ID, where the guard takes the ID's own words for a private question. */
export function nameAsOn(text: string): string | undefined {
  const name = nameOnId(text);
  // Asked last, as it takes the longest and few labels get here.
  return name !== undefined && isSensitive({ name: text }) ? name : undefined;
}

/** Whether `text` asks for a name and nothing else, as "Full name *" does. */
export const asksAName = (text: string): boolean => text.length <= LONGEST && isName(lessEnd(text));
