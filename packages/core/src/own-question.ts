// Whether a question of a form is about that one job or about who the person is, so that its answer
// goes to no other form (DESIGN.md, Your turn). Plain code decides it from the words alone. What is
// in doubt counts as such a question: a name, a place or a date can stand for any of the three.
import { dateWords } from "./own-question-dates.ts";
import { OWN_SECRETS } from "./own-question-secrets.ts";
import { OWN_SUBJECTS } from "./own-question-subjects.ts";
import { OWN_WORDS } from "./own-question-words.ts";

/** What is known of a job whose form asks. */
export interface AskingJob {
  readonly company: string | null;
  readonly role: string | null;
  readonly location: string | null;
}

/** Whether ApplyCalm knows the words of the language with `code`, whichever its region. */
export const knowsLanguage = (code: string): boolean => {
  const { language } = new Intl.Locale(code);
  // Bokmål and Nynorsk share their words here.
  return language in OWN_WORDS || language === "nb" || language === "nn";
};

const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06ED\u0640]/gu;
const LETTERS: ReadonlyMap<string, string> = new Map([
  ["أ", "ا"],
  ["إ", "ا"],
  ["آ", "ا"],
  ["ى", "ی"],
  ["ي", "ی"],
  ["ك", "ک"],
  ["ة", "ه"],
]);

/** `text` with one form of each letter and one space between its words. */
const plain = (text: string): string =>
  text
    .normalize("NFKC")
    .replaceAll(/\p{Cf}/gu, "")
    .replaceAll(ARABIC_MARKS, "")
    .replaceAll(/[أإآىيكة]/gu, (letter) => LETTERS.get(letter) ?? letter)
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

// Words of these scripts stand with no space between them, or with their endings.
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Hangul}]/u;
const ARABIC_OR_HEBREW = /^[\p{sc=Arabic}\p{sc=Hebrew}]/u;
// "and", "in", "to" and "the" are written on the word they stand before.
const JOINED = "(?:[وفبلکהובלמש]{0,2}(?:ال)?)?";

const parts = (words: string): string[] => words.split(", ").filter((word) => word !== "");

/** What finds `word` in a plain text: the word alone, or all that begins with it. */
function finderOf(word: string, alone: boolean): string {
  const text = plain(word);
  if (UNSPACED.test(text)) return text;
  const before = ARABIC_OR_HEBREW.test(text) ? `(?<= )${JOINED}` : "(?<= )";
  // A short Arabic word begins many others, so it counts alone.
  const whole = alone || (ARABIC_OR_HEBREW.test(text) && text.length <= 3);
  return `${before}${text}${whole ? "(?= )" : ""}`;
}

/** What finds `word` as the tables of words write it (own-question-words.ts). */
function written(word: string): string {
  if (word.startsWith("^")) return `^ ${plain(word)}(?= )`;
  return word.startsWith("=") ? finderOf(word.slice(1), true) : finderOf(word, false);
}

const oneOf = (words: readonly string[]): RegExp => new RegExp(words.map(written).join("|"), "u");

const once = <T>(make: () => T): (() => T) => {
  let made: { readonly value: T } | undefined;
  return () => (made ??= { value: make() }).value;
};

// Every language is looked for, as a posting in one can have its form in another.
const ownWords = once(() =>
  oneOf(
    [
      ...Object.values(OWN_WORDS).flatMap(({ job, person }) => [job, person]),
      ...Object.values(OWN_SUBJECTS).flatMap(({ permit, place, letter }) => [
        permit,
        place,
        letter,
      ]),
      ...Object.values(OWN_SECRETS),
    ].flatMap(parts),
  ),
);

const LANGUAGES = Object.keys(OWN_WORDS);

/** Every country's name in each language, as "Norway" and "النرويج". */
const countries = once(() => {
  const letters = Array.from({ length: 26 }, (_, at) => String.fromCodePoint(65 + at));
  const codes = letters.flatMap((one) => letters.map((other) => one + other));
  const names = LANGUAGES.flatMap((language) => {
    const named = new Intl.DisplayNames(language, { type: "region", fallback: "none" });
    return codes.flatMap((code) => {
      const name = named.of(code);
      return name === undefined ? [] : [`=${name}`];
    });
  });
  return oneOf([...new Set(names)]);
});

// "May" is a month and begins many questions. Its capital tells it apart inside a line.
const dates = once(() => oneOf(dateWords(LANGUAGES).filter((name) => plain(name) !== "may")));

const cities = once(
  () =>
    new Set(
      Intl.supportedValuesOf("timeZone").flatMap((zone) => plain(zone.split("/").at(-1) ?? "")),
    ),
);

/** The names of the languages in English, which are written with a capital. */
const languageNames = once(() => {
  const named = new Intl.DisplayNames("en", { type: "language" });
  return new Set(LANGUAGES.map((language) => named.of(language)));
});

const YEAR_OR_DAY = /(?<!\p{Nd})(?:19|20)\d\d(?!\p{Nd})|\d{1,4}[./-]\d{1,2}[./-]\d{1,4}/u;
/** Digits of any script as those of English, which a date is looked for in. */
const digits = (text: string): string =>
  text.replaceAll(/\p{Nd}/gu, (digit) => {
    const at = digit.codePointAt(0) ?? 0;
    let zero = at;
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && at - zero < 9) zero -= 1;
    return String(at - zero);
  });

const ADDRESS = /[\p{L}\p{N}-]\.[\p{L}]{2,}|@|:\/\//u;

// Words that take a capital inside a sentence and name nothing: a letter alone, as in "I" and "C++",
// what a form asks for by its letters, and the polite "you" of many languages.
const NO_NAME =
  /^(?:\p{L}|CV|HR|PDF|URL|GPA|PhD|B2B|B2C|Sie|Ihn\p{L}*|Ihr\p{L}*|Lei|Su[aeio]\p{L}?|Uw?|Ud|Vd|Usted\p{L}*|Pan\p{L}{0,3}|Tw[oó]\p{L}*|Anda|Państw\p{L}*|V[áa][smš]\p{L}*|Vy|Vi|Jūs\p{L}*|De|Dem|Deres|В[аи][шмс]?\p{L}*|Вы)$/u;
const GERMAN = /(?<= )(?:sie|ihre?[nmrs]?|haben|sind|ist|wie|wann|welche[nmrs]?|ihnen)(?= )/u;
// "in", "at", "to" and "near" before a name say where, in languages with capitals.
const WHERE =
  /^(?:in|at|to|near|from|nach|bei|aus|von|à|en|au|chez|em|para|a|de|til|i|på|w|do|z|te|naar|uit|v|ve|na|în|la|din)$/iu;
const CAPITAL = /^\p{Lu}/u;

const wordsIn = (line: string): string[] =>
  line.split(/[^\p{L}\p{M}\p{N}'’]+/u).filter((word) => word !== "");

/** Whether the capitals of `words` say nothing, as in a heading or in a line of capitals alone. */
function headed(words: readonly string[]): boolean {
  const long = words.slice(1).filter((word) => word.length > 3);
  return long.length > 0 && long.every((word) => CAPITAL.test(word));
}

/** The codes of the currencies, as "EUR", which a form writes beside an amount. */
const currencies = once(() => new Set(Intl.supportedValuesOf("currency")));

const isNamed = (word: string): boolean =>
  CAPITAL.test(word) &&
  !NO_NAME.test(word) &&
  !currencies().has(word) &&
  !languageNames().has(word);

const isCity = (word: string): boolean => cities().has(plain(word));

/** What stands before a part of a question: a bracket or a quote, or any other mark. */
const ASIDE = /[\p{Ps}\p{Pi}"]/u;
const MARKS = /([\n.!?:;*\p{Ps}\p{Pe}\p{Pi}\p{Pf}"¿¡]+)/u;

/**
 * Whether a later part of a question opens with a name, as "(Oslo)" does. A capital alone tells it
 * in a bracket. After another mark a sentence can begin, so there it has to stand alone or be a city.
 */
function opensNamed(line: string, mark: string): boolean {
  const [first, ...rest] = wordsIn(line);
  if (first === undefined || !isNamed(first)) return false;
  return ASIDE.test(mark) || rest.length === 0 || isCity(first);
}

/** Whether a part of `question` after its first words opens with a name. */
function namesLater(question: string): boolean {
  const parted = question.split(MARKS);
  const begins = parted.findIndex((part, at) => at % 2 === 0 && wordsIn(part).length > 0);
  return parted.some(
    (part, at) => at % 2 === 0 && at > begins && opensNamed(part, parted[at - 1] ?? ""),
  );
}

/** Whether a word of `line` after its first is written as a name is. */
function namesSome(line: string): boolean {
  const words = wordsIn(line);
  const loose = headed(words) || GERMAN.test(` ${plain(line)} `);
  return words.some((word, at) => {
    if (at === 0) return false;
    const where = WHERE.test(words[at - 1] ?? "");
    // A person can write a city in small letters too.
    if (!isNamed(word)) return where && isCity(word);
    return !loose || where || isCity(word);
  });
}

const NAME_LETTERS = 3;
const holds = (text: string, words: string): boolean =>
  words !== "" && (UNSPACED.test(words) ? text.includes(words) : text.includes(` ${words} `));

/** Whether `text` has a word of the employer's name or the job's place, or the whole of its title. */
const namesJob = (text: string, { company, role, location }: AskingJob): boolean =>
  holds(text, plain(role ?? "")) ||
  [company, location].some((name) =>
    plain(name ?? "")
      .split(" ")
      .some((word) => (word.length >= NAME_LETTERS || UNSPACED.test(word)) && holds(text, word)),
  );

/** Whether `question` is about one job or about who the person is. `jobs` are all that wait. */
export function isOwnQuestion(question: string, jobs: readonly AskingJob[]): boolean {
  const asks = question.normalize("NFKC").replaceAll(/\p{Cf}/gu, "");
  const text = ` ${plain(question)} `;
  return (
    ADDRESS.test(asks) ||
    YEAR_OR_DAY.test(digits(asks)) ||
    jobs.some((job) => namesJob(text, job)) ||
    [ownWords, dates, countries].some((words) => words().test(text)) ||
    asks.split(MARKS).some(namesSome) ||
    namesLater(asks)
  );
}
