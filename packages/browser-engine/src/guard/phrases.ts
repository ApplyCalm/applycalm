// Finds the phrases of the language tables in a folded text (fold.ts). Every language's phrases are
// read at once, whatever language the page says it is in, so a page that says it wrong, or not at
// all, switches no word off.
import { foldedWords, type Folded } from "./fold.ts";
import { type LanguageWords, phrasesOf } from "./languages/shape.ts";

/** One phrase of a table. */
export interface Phrase {
  readonly text: string;
  readonly unspaced: boolean;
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

/** The rest of a word, which a "*" stands for. */
const REST = "[^ \\n]*";
const NONE = "(?!)";

/** The pattern of `phrase` among words with a space around each, without the space before it. */
const spacedSource = ({ text }: Phrase): string =>
  text
    .split(" ")
    .map((word) => {
      const core = foldedWords(word);
      return `${word.startsWith("*") ? REST : ""}${core}${word.endsWith("*") ? REST : ""}`;
    })
    .join(" ");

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
    starting: anyOf(spaced.filter((phrase) => !glued.includes(phrase)).map(spacedSource)),
    inside: anyOf(glued.map((phrase) => spacedSource({ ...phrase, text: phrase.text.slice(1) }))),
    squashed: anyOf(
      phrases
        .filter((phrase) => phrase.unspaced && !isWhole(phrase))
        .map(({ text }) => foldedWords(text).replaceAll(" ", "")),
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
  const plain = phrases.map(({ text, unspaced }) => ({
    text: text.replace(WHOLE, ""),
    unspaced,
  }));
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
