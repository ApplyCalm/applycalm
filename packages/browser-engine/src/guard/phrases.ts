// Finds the phrases of the language tables in a folded text (fold.ts). Every language's phrases are
// read at once, whatever language the page says it is in, so a page that says it wrong, or not at
// all, switches no word off.
import { foldedOf, foldedWords, type Folded, holdsOther } from "./fold.ts";
import { type LanguageWords, phrasesOf } from "./languages/shape.ts";
import { type Lead, lookupOf } from "./phrase-lookup.ts";

/** The rest of a word, which a "*" stands for. */
const REST = "[^ \\n]*";
const NONE = "(?!)";
// A shorter word with an ending is too often another word, and so is a stem as short.
const FEWEST_LETTERS = 3;

/** One phrase of a table. */
export interface Phrase {
  readonly text: string;
  readonly unspaced: boolean;
  /** The table of what the language joins to each of its words, where that makes no other word. */
  readonly bends?: LanguageWords;
}

/** What a language joins to a word, as patterns: before it and after it. */
interface Bends {
  readonly starts: string;
  readonly ends: string;
  /** The space between two words, with those that may stand there. */
  readonly between: string;
}

const WORDS = new Map<string, string>();
/** `word` of a table folded, each once, as many phrases share it. */
function wordOf(word: string): string {
  const folded = WORDS.get(word) ?? foldedWords(word);
  WORDS.set(word, folded);
  return folded;
}

/** Any of the pieces in `list`, or none of them. */
const optional = (list: string): string => {
  const pieces = phrasesOf(list).map(foldedWords);
  return pieces.length === 0 ? "" : `(?:${pieces.join("|")})?`;
};

const NO_BENDS: Bends = { starts: "", ends: "", between: " " };
const BENDS = new Map<LanguageWords, Bends>();

/** What `words` says its language joins to a word (languages/shape.ts), made at the first need of it. */
function bendsOf(words: LanguageWords | undefined): Bends {
  if (words === undefined) return NO_BENDS;
  const known = BENDS.get(words);
  if (known !== undefined) return known;
  const { starts = "", endings = [], inserts = "" } = words;
  const bends = {
    starts: optional(starts).repeat(2),
    ends: endings.map(optional).join(""),
    between: `${inserts === "" ? "" : `(?: (?:${phrasesOf(inserts).map(foldedWords).join("|")}))?`} `,
  };
  BENDS.set(words, bends);
  return bends;
}

const WHOLE = "=";
/** Whether `phrase` counts only as a whole name. */
export const isWhole = ({ text }: Phrase): boolean => text.startsWith(WHOLE);

/** The phrases `of` picks out of every table. */
export const inTables = (
  tables: readonly LanguageWords[],
  of: (words: LanguageWords) => string | undefined,
): Phrase[] =>
  tables.flatMap((words) =>
    phrasesOf(of(words)).map((text) => ({ text, unspaced: words.unspaced === true })),
  );

/** `phrases` of the table `words`, each word also with what its language joins to it. */
export const bent = (words: LanguageWords, phrases: readonly Phrase[]): Phrase[] =>
  phrases.map((phrase) => ({ ...phrase, bends: words }));

// An ending takes the place of a word's last letters, two at most.
const MOST_DROPPED = 2;

/** The letters of `core` that stay when its language joins something to its end. */
function stemOf(core: string, { endings = [], drops = "" }: LanguageWords): string {
  if (endings.length === 0) return core;
  const dropped = wordOf(drops);
  let end = core.length;
  while (end > core.length - MOST_DROPPED && dropped.includes(core.charAt(end - 1))) end -= 1;
  return end < FEWEST_LETTERS ? core : core.slice(0, end);
}

/** The pattern of `core` with what its language may join to its end. */
function endedSource(core: string, words: LanguageWords): string {
  const { ends } = bendsOf(words);
  if (core.length < FEWEST_LETTERS) return core;
  const stem = stemOf(core, words);
  const cut = core.slice(stem.length);
  if (cut === "") return `${core}${ends}`;
  // Czech "pasu" is "of a passport", and its stem alone is "not" in French.
  const more = stem.length === FEWEST_LETTERS ? "(?! )" : "";
  return `${stem}(?:${cut}${ends}|${more}${ends})`;
}

/** The pattern of `phrase` among words with a space around each, without the space before it. */
const spacedSource = ({ text, bends }: Phrase): string =>
  text
    .split(" ")
    .map((word, at) => {
      const core = wordOf(word);
      const glued = word.startsWith("*") ? REST : "";
      if (word.endsWith("*")) return `${glued}${core}${REST}`;
      if (bends === undefined) return `${glued}${core}`;
      // What stands before the first word is added to all of them at once, by their first letters.
      const starts = at === 0 || core.length < FEWEST_LETTERS ? "" : bendsOf(bends).starts;
      return `${glued}${starts}${endedSource(core, bends)}`;
    })
    .join(bendsOf(bends).between);

/** The pattern of `phrase` in text without spaces, which a space in it lets a particle stand at. */
const squashedSource = ({ text, bends }: Phrase): string =>
  text.split(" ").map(wordOf).join(bendsOf(bends).ends).replaceAll(" ", "");

/** What may stand before the first word of each of `phrases`. */
const startsOf = (phrases: readonly Phrase[]): string[] => [
  ...new Set(phrases.map(({ bends }) => bendsOf(bends).starts)),
];

/** Any of `sources`, those that start with one letter tried only at that letter. */
function anyOf(sources: readonly string[]): string {
  const byLetter = new Map<string, string[]>();
  for (const source of new Set(sources)) {
    const letter = source.slice(0, 1);
    byLetter.set(letter, [...(byLetter.get(letter) ?? []), source.slice(1)]);
  }
  const each = [...byLetter].map(([letter, rests]) => `${letter}(?:${rests.join("|")})`);
  return each.length === 0 ? NONE : `(?:${each.join("|")})`;
}

/** Any of `phrases` at a word's start, each after what its language may join before it. */
function anyStarting(phrases: readonly Phrase[]): string {
  const each = startsOf(phrases).map((starts) => {
    const theirs = phrases.filter(({ bends }) => bendsOf(bends).starts === starts);
    return `${starts}${anyOf(theirs.map(spacedSource))}`;
  });
  return each.length === 0 ? NONE : `(?:${each.join("|")})`;
}

/** The patterns that find some phrases: at a word's start, inside a word, and in squashed text. */
interface Sources {
  readonly starting: string;
  readonly inside: string;
  readonly squashed: string;
}

function sourcesOf(phrases: readonly Phrase[]): Sources {
  const spaced = phrases.filter((phrase) => !phrase.unspaced && !isWhole(phrase));
  const glued = spaced.filter(({ text }) => text.startsWith("*"));
  return {
    starting: anyStarting(spaced.filter((phrase) => !glued.includes(phrase))),
    inside: anyOf(glued.map((phrase) => spacedSource({ ...phrase, text: phrase.text.slice(1) }))),
    squashed: anyOf(
      phrases.filter((phrase) => phrase.unspaced && !isWhole(phrase)).map(squashedSource),
    ),
  };
}

/** The letters of `word` that every form of it holds. */
function lettersIn(word: string, { unspaced, bends }: Phrase): string {
  const core = wordOf(word);
  if (unspaced) return core.replaceAll(" ", "");
  return bends === undefined || word.endsWith("*") ? core : stemOf(core, bends);
}

/** The letters `phrase` starts with, and where in a text they stand. */
function leadOf(phrase: Phrase): Lead {
  const [word = ""] = phrase.text.split(" ", 1);
  const joined = word.startsWith("*") || phrase.bends?.starts !== undefined;
  const place = phrase.unspaced ? "run" : joined ? "inside" : "word";
  return { place, letters: lettersIn(word, phrase) };
}

const RESTS = new WeakMap<Phrase, readonly string[]>();
/** The letters of each word of `phrase` after its first. */
function restOf(phrase: Phrase): readonly string[] {
  const known = RESTS.get(phrase);
  if (known !== undefined) return known;
  const words = phrase.text.split(" ").slice(1);
  const rest = words.map((word) => lettersIn(word, phrase));
  RESTS.set(phrase, rest);
  return rest;
}

/** Whether `text` holds the letters of each word of `phrase` after its first. */
const holdsRest = ({ spaced, squashed }: Folded, phrase: Phrase): boolean =>
  restOf(phrase).every((letters) => (phrase.unspaced ? squashed : spaced).includes(letters));

type Near = (text: Folded) => readonly Phrase[];

/** What finds those of `phrases` whose letters a text holds, of which every pattern below is made. */
function nearOf(phrases: readonly Phrase[], lead = leadOf): Near {
  const near = lookupOf(phrases, lead);
  return (text) => {
    const held = near(text);
    return held.length === 0 ? held : held.filter((phrase) => holdsRest(text, phrase));
  };
}
/** The same, where a phrase may also stand inside a word, after another. */
const insideOf = (phrases: readonly Phrase[]): Near =>
  nearOf(phrases, (phrase) => {
    const { place, letters } = leadOf(phrase);
    return { place: place === "word" ? "inside" : place, letters };
  });

/** What finds phrases in a text. */
export type Finder = (text: Folded) => boolean;

/** Finds any of `phrases` anywhere in a text, one marked "=" left out. */
export function finderOf(phrases: readonly Phrase[]): Finder {
  const near = nearOf(phrases.filter((phrase) => !isWhole(phrase)));
  return (text) => {
    const held = near(text);
    if (held.length === 0) return false;
    const { starting, inside, squashed } = sourcesOf(held);
    return (
      new RegExp(`(?: ${starting}|${inside})(?= )`).test(text.spaced) ||
      new RegExp(squashed).test(text.squashed)
    );
  };
}

/** Finds one of `phrases` at the start of a text, after any of `before`. */
export function startOf(phrases: readonly Phrase[], before: readonly Phrase[]): Finder {
  const [near, nearBefore] = [nearOf(phrases), nearOf(before)];
  return (text) => {
    const held = near(text);
    if (held.length === 0) return false;
    const [first, lead] = [sourcesOf(held), sourcesOf(nearBefore(text))];
    return (
      new RegExp(`^(?: ${lead.starting}(?= ))* ${first.starting}(?= )`).test(text.spaced) ||
      new RegExp(`^(?:${lead.squashed})*${first.squashed}`).test(text.squashed)
    );
  };
}

/** Finds one of `phrases` at the end of a text. */
export function endOf(phrases: readonly Phrase[]): Finder {
  const near = nearOf(phrases);
  return (text) => {
    const held = near(text);
    if (held.length === 0) return false;
    const { starting, inside, squashed } = sourcesOf(held);
    return (
      new RegExp(`(?: ${starting}|${inside}) (?:\\n|$)`).test(text.spaced) ||
      new RegExp(`${squashed}$`).test(text.squashed)
    );
  };
}

/** Finds one of `seconds` after one of `firsts`, with at most `between` words between them. */
export function followedOf(
  firsts: readonly Phrase[],
  seconds: readonly Phrase[],
  between: number,
): Finder {
  const [near, nearAfter] = [nearOf(firsts), insideOf(seconds)];
  return (text) => {
    const held = near(text);
    const after = held.length === 0 ? [] : nearAfter(text);
    if (after.length === 0) return false;
    const [first, second] = [sourcesOf(held), sourcesOf(after)];
    // One word may hold both, as "Ausweisnummer" does, where the first takes any ending.
    const spaced = ` ${first.starting}(?:(?: [^ \\n]+){0,${between}} )?${second.starting}(?= )`;
    return (
      new RegExp(spaced).test(text.spaced) ||
      new RegExp(`${first.squashed}.{0,${between * 2}}${second.squashed}`).test(text.squashed)
    );
  };
}

// A name of more words than these is a sentence, which no list of short words is the whole of.
const MOST_WORDS = 6;

/** The words of `text` in each of its forms. */
const formsOf = ({ spaced }: Folded): string[][] =>
  spaced.split("\n").map((form) => form.trim().split(" "));

/** Whether a text of `most` words holds nothing but some of `phrases`, and words of `around`. */
export function onlyOf(
  phrases: readonly Phrase[],
  around: readonly Phrase[],
  most = MOST_WORDS,
): Finder {
  const plain = phrases.map((phrase) => ({ ...phrase, text: phrase.text.replace(WHOLE, "") }));
  const [near, nearAround] = [nearOf(plain), nearOf(around)];
  const joinsLatin = around.some((phrase) => phrase.unspaced && !holdsOther(phrase.text));
  return (text) => {
    const held = near(text);
    // Only a word of asking taken out of a run can join letters to a phrase it did not hold.
    if (held.length === 0 && !joinsLatin && !text.other) return false;
    const forms = formsOf(text).filter((words) => words.length <= most);
    if (forms.length === 0) return false;
    const asking = sourcesOf(nearAround(text));
    const run = text.squashed.replaceAll(new RegExp(asking.squashed, "g"), "");
    // Letters that stood apart may make a phrase once the words of asking between them are gone.
    const inRun = run === text.squashed ? held : near(foldedOf(` ${run} `));
    if (
      inRun.some(({ unspaced }) => unspaced) &&
      new RegExp(`^(?:${sourcesOf(inRun).squashed})+$`).test(run)
    )
      return true;
    if (held.length === 0) return false;
    const spaced = new RegExp(`^(?: ${sourcesOf(held).starting}(?= ))+ $`);
    const asks = new RegExp(`^${asking.starting}$`);
    return forms.some((words) =>
      [words, words.filter((word) => !asks.test(word))].some((kept) =>
        spaced.test(` ${kept.join(" ")} `),
      ),
    );
  };
}

// A step's name says a few words, as many as "Go on to the next page 2 of 3" has at most.
const MOST_IN_A_STEP = 12;
const MOST_LETTERS_IN_A_STEP = 40;
const NUMBER = String.raw`\d{1,3}`;
const DIGIT = /\d/;

/** Whether `run` is some of `pieces` and digits one after another, each letter in one of them. */
function isRunOf(run: string, pieces: readonly string[]): boolean {
  const reached = new Set([0]);
  for (const at of reached) {
    if (DIGIT.test(run.charAt(at))) reached.add(at + 1);
    for (const piece of pieces) if (run.startsWith(piece, at)) reached.add(at + piece.length);
  }
  return reached.has(run.length);
}

/** Whether a text holds nothing but some of `phrases` and numbers, with no word or letter left over. */
export function madeOf(phrases: readonly Phrase[]): Finder {
  const near = nearOf(phrases);
  const unspaced = phrases.some((phrase) => phrase.unspaced);
  return (text) => {
    const forms = formsOf(text).filter((words) => words.length <= MOST_IN_A_STEP);
    const isShort = text.squashed !== "" && text.squashed.length <= MOST_LETTERS_IN_A_STEP;
    if (forms.length === 0 && !isShort) return false;
    const held = near(text);
    const all = new RegExp(`^(?: (?:${sourcesOf(held).starting}|${NUMBER})(?= ))+ $`);
    const pieces = held
      .filter((phrase) => phrase.unspaced)
      .map((phrase) => foldedWords(phrase.text).replaceAll(" ", ""));
    return (
      forms.some((words) => all.test(` ${words.join(" ")} `)) ||
      (unspaced && isShort && isRunOf(text.squashed, pieces))
    );
  };
}

/** Leaves something out of a text, or gives nothing when the text does not hold it. */
export type Remover = (text: Folded) => Folded | undefined;

/**
 * Leaves out one of `firsts` and one of `seconds` after it, at most `between` words apart, and
 * keeps the words between them.
 */
export function followedLessOf(
  firsts: readonly Phrase[],
  seconds: readonly Phrase[],
  between: number,
): Remover {
  const [near, nearAfter] = [nearOf(firsts), nearOf(seconds)];
  return (text) => {
    const held = near(text);
    const after = held.length === 0 ? [] : nearAfter(text);
    if (after.length === 0) return undefined;
    const [first, second] = [sourcesOf(held), sourcesOf(after)];
    const run = new RegExp(`${first.squashed}(.{0,${between * 2}}?)${second.squashed}`);
    if (run.test(text.squashed)) return foldedOf(` ${text.squashed.replace(run, "$1")} `);
    const pair = new RegExp(
      ` ${first.starting}((?: [^ \\n]+){0,${between}}?) ${second.starting}(?= )`,
    );
    const line = text.spaced.split("\n").find((each) => pair.test(each));
    return line === undefined ? undefined : foldedOf(line.replace(pair, "$1"));
  };
}
