// Languages by their codes, as a posting, a saved answer and an application keep them
// (ARCHITECTURE §12.1, §12.5).
import { Schema } from "effect";

/** A language's code: the language, then its script and its region where they matter, as in pt-BR. */
export const LanguageCode = Schema.String.check(
  Schema.isPattern(/^[A-Za-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|\d{3}))?$/),
);

/** Whether `code` is written as a language's code, as a CV's language may be any words. */
export const isLanguageCode = Schema.is(LanguageCode);

/** The one spelling of a language's code, so "EN" and "en" are one language. */
export const canonicalCode = (code: string): string => Intl.getCanonicalLocales(code)[0] ?? code;

/** The code `tag` stands for, which may join its parts with an underscore, as ar_EG does. */
export function codeOfTag(tag: string): string | undefined {
  const code = tag.replaceAll("_", "-");
  return isLanguageCode(code) ? code : undefined;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

const PAIRS = LETTERS.flatMap((first) => LETTERS.map((second) => first + second));

/** The codes that may name a language: each of two letters, and those of three a job may ask for.
 * The platform names hundreds more, old ones among them. */
export const LANGUAGE_CODES: readonly string[] = [
  ...PAIRS,
  ..."ast bho ceb ckb fil gsw haw kab kea kok mai mni nso pcm sat tet yue zgh".split(" "),
].filter((code) => canonicalCode(code) === code);

// Names the platform gives in other words, or none at all.
const OTHER_NAMES: readonly (readonly [string, string])[] = [
  ["farsi", "fa"],
  ["bengali", "bn"],
  ["tagalog", "fil"],
  ["mandarin", "zh"],
  ["sorani", "ckb"],
  ["kurdish (sorani)", "ckb"],
  ["عربي", "ar"],
  ["إنكليزية", "en"],
  ["simplified chinese", "zh-Hans"],
  ["traditional chinese", "zh-Hant"],
];

// The scripts people name beside a language, as the platform calls two of them "Simplified Han".
const SCRIPT_NAMES: readonly (readonly [string, string])[] = [
  ["simplified", "Hans"],
  ["المبسطة", "Hans"],
  ["traditional", "Hant"],
  ["التقليدية", "Hant"],
  ["latin", "Latn"],
  ["اللاتينية", "Latn"],
  ["cyrillic", "Cyrl"],
  ["السيريلية", "Cyrl"],
];

/** A name without "language" beside it, and in Arabic without vowel marks and the spellings of a
 * letter that people mix. */
const spelled = (name: string) =>
  name
    .normalize("NFC")
    .replace(/[\u064B-\u0652]/gu, "")
    .trim()
    .replace(/^اللغة | language$/iu, "")
    .trim()
    .replace(/[أإآ]/gu, "ا")
    .replace(/ة/gu, "ه")
    .toLowerCase();

/** A name as the tables below have it: without the Arabic article too. */
const plainName = (name: string) => spelled(name).replace(/^ال/u, "");

/** What `names` has for `name`. Some begin with the article's letters and have none, as German's. */
const inNames = (names: ReadonlyMap<string, string>, name: string) =>
  names.get(plainName(name)) ?? names.get(spelled(name));

/** What `language` calls each language or region, or undefined where the platform would answer in its
 * own. */
const namesIn = (language: string, type: "language" | "region") =>
  Intl.DisplayNames.supportedLocalesOf(language).length === 0
    ? undefined
    : new Intl.DisplayNames(language, { type, fallback: "none" });

/** `codes` by what each of `names` calls them. The first of two codes with one name stands, as in
 * the list a person picks from. */
const byTheirNames = (
  codes: readonly string[],
  namesOf: (code: string) => readonly (Intl.DisplayNames | undefined)[],
  others: readonly (readonly [string, string])[],
): ReadonlyMap<string, string> =>
  new Map(
    [
      ...others,
      ...codes.flatMap((code) =>
        namesOf(code).flatMap((names) => {
          const name = names?.of(code);
          return name === undefined ? [] : [[name, code] as const];
        }),
      ),
    ]
      .toReversed()
      .map(([name, code]) => [plainName(name), code]),
  );

/** The codes of languages by their names in English, in Arabic and in the language itself, and those
 * of scripts and regions by their names in the first two. */
function readNames() {
  const languages = [namesIn("en", "language"), namesIn("ar", "language")];
  const regions = [namesIn("en", "region"), namesIn("ar", "region")];
  const known = LANGUAGE_CODES.filter((code) => languages[0]?.of(code) !== undefined);
  const places = PAIRS.map((pair) => pair.toUpperCase());
  return {
    languages: byTheirNames(
      known,
      (code) => [...languages, namesIn(code, "language")],
      OTHER_NAMES,
    ),
    variants: byTheirNames(places, () => regions, SCRIPT_NAMES),
  };
}

let named: ReturnType<typeof readNames> | undefined;

/**
 * The code of `language`, which is a code or, as an AI may write it, a name such as "Arabic". A
 * script or a country in brackets goes with it, as in "Chinese (Traditional)". Anything else there is
 * left out.
 */
export function codeOfLanguage(language: string): string | undefined {
  const tag = codeOfTag(language.trim());
  if (tag !== undefined) return canonicalCode(tag);
  const { languages, variants } = (named ??= readNames());
  const whole = inNames(languages, language);
  const [, name = "", inside = ""] = /^(.*?) ?\(([^()]*)\)$/u.exec(language.trim()) ?? [];
  const code = inNames(languages, name);
  if (whole !== undefined || code === undefined) return whole;
  const which = inside.split(/[,،]/u).map((part) => inNames(variants, part));
  const variant = which.find((part) => part !== undefined);
  return variant === undefined ? code : `${code}-${variant}`;
}

/** `language` by its code, or as it is where nobody knows it. */
export const languageAsCode = (language: string): string => codeOfLanguage(language) ?? language;

const ARABIC = /\p{Script=Arabic}/u;
const ARABIC_LETTER = /(?=\p{L})\p{Script=Arabic}/u;

/** The standard code for a text whose language nobody knows. */
export const UNKNOWN_LANGUAGE = "und";

/** The language of `text` by its letters alone: Arabic when it has an Arabic letter, else English. */
export const languageOf = (text: string): "ar" | "en" => (ARABIC_LETTER.test(text) ? "ar" : "en");

/** The kind of letters `text` is in. */
const lettersOf = (text: string) => {
  if (ARABIC_LETTER.test(text)) return "Arab";
  return /[^\P{L}\p{Script=Latin}]/u.test(text) ? "other" : "Latn";
};

// The letters of each script a language is mostly written in. Some engines call Urdu's Aran.
const SCRIPTS: ReadonlyMap<string, RegExp> = new Map([
  ["Latn", /\p{Script=Latin}/u],
  ["Arab", /\p{Script=Arabic}/u],
  ["Aran", /\p{Script=Arabic}/u],
  ["Cyrl", /\p{Script=Cyrillic}/u],
  ["Grek", /\p{Script=Greek}/u],
  ["Hebr", /\p{Script=Hebrew}/u],
  ["Armn", /\p{Script=Armenian}/u],
  ["Geor", /\p{Script=Georgian}/u],
  ["Ethi", /\p{Script=Ethiopic}/u],
  ["Deva", /\p{Script=Devanagari}/u],
  ["Beng", /\p{Script=Bengali}/u],
  ["Guru", /\p{Script=Gurmukhi}/u],
  ["Gujr", /\p{Script=Gujarati}/u],
  ["Orya", /\p{Script=Oriya}/u],
  ["Taml", /\p{Script=Tamil}/u],
  ["Telu", /\p{Script=Telugu}/u],
  ["Knda", /\p{Script=Kannada}/u],
  ["Mlym", /\p{Script=Malayalam}/u],
  ["Sinh", /\p{Script=Sinhala}/u],
  ["Thai", /\p{Script=Thai}/u],
  ["Laoo", /\p{Script=Lao}/u],
  ["Khmr", /\p{Script=Khmer}/u],
  ["Mymr", /\p{Script=Myanmar}/u],
  ["Tibt", /\p{Script=Tibetan}/u],
  ["Hans", /[\p{Script=Han}\p{Script=Bopomofo}]/u],
  ["Hant", /[\p{Script=Han}\p{Script=Bopomofo}]/u],
  ["Jpan", /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ["Kore", /[\p{Script=Hangul}\p{Script=Han}]/u],
]);

const scriptOf = (code: string) => new Intl.Locale(code).maximize().script ?? "";
const writtenInArabic = (code: string) => ["Arab", "Aran"].includes(scriptOf(code));

const hasLetters = (text: string) => /\p{L}/u.test(text);
// A letter Arabic's own alphabet lacks, as Persian, Urdu and Kurdish have.
const BEYOND_ARABIC = /(?![\u0621-\u063A\u0641-\u064A])(?=\p{L})\p{Script=Arabic}/u;

/**
 * Whether `text` may be in the language with `code`: its letters are that one's, beside Latin ones
 * as in "React", or it has none. A script the table lacks may hold any but Latin and Arabic ones.
 */
export function mayBeIn(text: string, code: string): boolean {
  if (!hasLetters(text)) return true;
  const own = SCRIPTS.get(scriptOf(code));
  const beyond = text.match(/[^\P{L}\p{Script=Latin}\p{Script=Common}]/gu) ?? [];
  if (beyond.length === 0) return own?.test("a") === true;
  return own === undefined ? !ARABIC.test(text) : beyond.every((letter) => own.test(letter));
}

/**
 * The language of `text`, which the person typed where `expected` is asked for. People answer in
 * English on a German form too, so Latin letters are known only on an English one, and Arabic's
 * letters anywhere but on a form in another language written with them.
 */
export function languageIn(text: string, expected: string | null): string {
  if (!hasLetters(text)) return expected ?? UNKNOWN_LANGUAGE;
  const asked = expected === null ? undefined : new Intl.Locale(expected).language;
  const letters = lettersOf(text);
  if (letters === "Latn" && expected !== null && asked === "en") return expected;
  if (letters !== "Arab" || BEYOND_ARABIC.test(text.normalize("NFKC"))) return UNKNOWN_LANGUAGE;
  if (expected === null || !writtenInArabic(expected)) return "ar";
  return asked === "ar" ? expected : UNKNOWN_LANGUAGE;
}
