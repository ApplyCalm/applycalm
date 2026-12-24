// Finds the phrases of the language tables in a folded text (fold.ts). Every language's phrases are
// read at once, whatever language the page says it is in, so a page that says it wrong, or not at
// all, switches no word off.
import { foldedWords, type Folded } from "./fold.ts";
import { type LanguageWords, phrasesOf } from "./languages/shape.ts";

/** The rest of a word, which a "*" stands for. */
const REST = "[^ \\n]*";
const NONE = "(?!)";
// A shorter word with an ending is too often another word, and so is a stem as short.
const FEWEST_LETTERS = 3;

/** One phrase of a table. */
export interface Phrase {
  readonly text: string;
  readonly unspaced: boolean;
  /** What the language joins to each of its words, where that makes no other word of it. */
  readonly bends?: Bends;
}

/** What a language joins to a word, as patterns: before it, after it, and what the last takes off. */
interface Bends {
  readonly starts: string;
  readonly ends: string;
  readonly drops: RegExp;
  /** The space between two words, with those that may stand there. */
  readonly between: string;
}

/** Any of the pieces in `list`, or none of them. */
const optional = (list: string): string => {
  const pieces = phrasesOf(list).map(foldedWords);
  return pieces.length === 0 ? "" : `(?:${pieces.join("|")})?`;
};

/** What `words` says its language joins to a word (languages/shape.ts). */
export function bendsOf(words: LanguageWords): Bends {
  const { starts = "", endings = [], drops = "", inserts = "" } = words;
  return {
    starts: optional(starts).repeat(2),
    ends: endings.map(optional).join(""),
    drops: new RegExp(drops === "" ? NONE : `[${drops}]{1,2}$`, "u"),
    between: `${inserts === "" ? "" : `(?: (?:${phrasesOf(inserts).map(foldedWords).join("|")}))?`} `,
  };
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
  phrases.map((phrase) => ({ ...phrase, bends: bendsOf(words) }));

/** The pattern of `core` with what its language may join to its end. */
function endedSource(core: string, { ends, drops }: Bends): string {
  if (ends === "" || core.length < FEWEST_LETTERS) return core;
  const stem = core.replace(drops, "");
  const cut = core.slice(stem.length);
  if (cut === "" || stem.length < FEWEST_LETTERS) return `${core}${ends}`;
  // Czech "pasu" is "of a passport", and its stem alone is "not" in French.
  const more = stem.length === FEWEST_LETTERS ? "(?! )" : "";
  return `${stem}(?:${cut}${ends}|${more}${ends})`;
}

/** The pattern of `phrase` among words with a space around each, without the space before it. */
const spacedSource = ({ text, bends }: Phrase): string =>
  text
    .split(" ")
    .map((word, at) => {
      const core = foldedWords(word);
      const glued = word.startsWith("*") ? REST : "";
      if (word.endsWith("*")) return `${glued}${core}${REST}`;
      if (bends === undefined) return `${glued}${core}`;
      // What stands before the first word is added to all of them at once, by their first letters.
      const starts = at === 0 || core.length < FEWEST_LETTERS ? "" : bends.starts;
      return `${glued}${starts}${endedSource(core, bends)}`;
    })
    .join(bends?.between ?? " ");

/** The pattern of `phrase` in text without spaces, which a space in it lets a particle stand at. */
const squashedSource = ({ text, bends }: Phrase): string =>
  text
    .split(" ")
    .map(foldedWords)
    .join(bends?.ends ?? "")
    .replaceAll(" ", "");

/** What may stand before the first word of each of `phrases`. */
const startsOf = (phrases: readonly Phrase[]): string[] => [
  ...new Set(phrases.map(({ bends }) => bends?.starts ?? "")),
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
    const theirs = phrases.filter(({ bends }) => (bends?.starts ?? "") === starts);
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

/** What finds phrases in a text. */
export type Finder = (text: Folded) => boolean;

/** Finds any of `phrases` anywhere in a text, one marked "=" left out. */
export function finderOf(phrases: readonly Phrase[]): Finder {
  const { starting, inside, squashed } = sourcesOf(phrases);
  const spaced = new RegExp(`(?: ${starting}|${inside})(?= )`);
  const run = new RegExp(squashed);
  return (text) => spaced.test(text.spaced) || run.test(text.squashed);
}

/** Finds one of `phrases` at the start of a text, after any of `before`. */
export function startOf(phrases: readonly Phrase[], before: readonly Phrase[]): Finder {
  const [first, lead] = [sourcesOf(phrases), sourcesOf(before)];
  const spaced = new RegExp(`^(?: ${lead.starting}(?= ))* ${first.starting}(?= )`);
  const run = new RegExp(`^(?:${lead.squashed})*${first.squashed}`);
  return (text) => spaced.test(text.spaced) || run.test(text.squashed);
}

/** Finds one of `phrases` at the end of a text. */
export function endOf(phrases: readonly Phrase[]): Finder {
  const { starting, inside, squashed } = sourcesOf(phrases);
  const spaced = new RegExp(`(?: ${starting}|${inside}) (?:\\n|$)`);
  const run = new RegExp(`${squashed}$`);
  return (text) => spaced.test(text.spaced) || run.test(text.squashed);
}

/** Finds one of `seconds` after one of `firsts`, with at most `between` words between them. */
export function followedOf(
  firsts: readonly Phrase[],
  seconds: readonly Phrase[],
  between: number,
): Finder {
  const [first, second] = [sourcesOf(firsts), sourcesOf(seconds)];
  // One word may hold both, as "Ausweisnummer" does, where the first takes any ending.
  const spaced = new RegExp(
    ` ${first.starting}(?:(?: [^ \\n]+){0,${between}} )?${second.starting}(?= )`,
  );
  const run = new RegExp(`${first.squashed}.{0,${between * 2}}${second.squashed}`);
  return (text) => spaced.test(text.spaced) || run.test(text.squashed);
}

// A name of more words than these is a sentence, which no list of short words is the whole of.
const MOST_WORDS = 6;

/** The words of `text` in each of its forms. */
const formsOf = ({ spaced }: Folded): string[][] =>
  spaced.split("\n").map((form) => form.trim().split(" "));

/** Whether a text holds nothing but some of `phrases`, and words of `around` among them. */
export function onlyOf(phrases: readonly Phrase[], around: readonly Phrase[]): Finder {
  const plain = phrases.map((phrase) => ({ ...phrase, text: phrase.text.replace(WHOLE, "") }));
  const [each, asking] = [sourcesOf(plain), sourcesOf(around)];
  const [spaced, run] = [
    new RegExp(`^(?: ${each.starting}(?= ))+ $`),
    new RegExp(`^(?:${each.squashed})+$`),
  ];
  const [asks, asksInRun] = [new RegExp(`^${asking.starting}$`), new RegExp(asking.squashed, "g")];
  return (text) =>
    formsOf(text)
      .filter((words) => words.length <= MOST_WORDS)
      .some((words) => {
        const kept = words.filter((word) => !asks.test(word)).join(" ");
        const squashed = words.join("").replaceAll(asksInRun, "");
        return (
          spaced.test(` ${kept} `) || run.test(squashed) || spaced.test(` ${words.join(" ")} `)
        );
      });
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
  const all = new RegExp(`^(?: (?:${sourcesOf(phrases).starting}|${NUMBER})(?= ))+ $`);
  const pieces = phrases
    .filter(({ unspaced }) => unspaced)
    .map(({ text }) => foldedWords(text).replaceAll(" ", ""));
  return (text) =>
    formsOf(text).some(
      (words) => words.length <= MOST_IN_A_STEP && all.test(` ${words.join(" ")} `),
    ) ||
    (pieces.length > 0 &&
      text.squashed !== "" &&
      text.squashed.length <= MOST_LETTERS_IN_A_STEP &&
      isRunOf(text.squashed, pieces));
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
  const [first, second] = [sourcesOf(firsts), sourcesOf(seconds)];
  const pair = new RegExp(
    ` ${first.starting}((?: [^ \\n]+){0,${between}}?) ${second.starting}(?= )`,
  );
  const run = new RegExp(`${first.squashed}(.{0,${between * 2}}?)${second.squashed}`);
  return ({ spaced, squashed }) => {
    if (run.test(squashed)) {
      const rest = squashed.replace(run, "$1");
      return { spaced: ` ${rest} `, squashed: rest };
    }
    const line = spaced.split("\n").find((each) => pair.test(each));
    const rest = line?.replace(pair, "$1");
    return rest === undefined ? undefined : { spaced: rest, squashed: rest.replaceAll(" ", "") };
  };
}
