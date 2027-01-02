// Azerbaijani's "ə", which its forms write in most of their words. The guard takes it for a letter
// like any other, as the owner chose on 2027-01-02, and reads it as an "e" (fold.ts). No other
// language here writes it, so where it stands in for a vowel of a word the guard's rules know, as in
// "Pəssport" and "Continue and səbmit", the text is an odd one (odd.ts). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { isEnglishWord } from "./english.ts";
import { DROPS, FILES } from "./files.ts";
import { LANGUAGES } from "./languages/all.ts";
import { AZERBAIJANI } from "./languages/azerbaijani.ts";
import { CARD_NAME, ENGLISH, SHORT_OR_BESIDE } from "./sensitive-english.ts";
import { ENDS, MOVES, SENDS, STATES } from "./sends.ts";
import { KEEPS, PERSONS } from "./steps.ts";
import { setOf } from "./words.ts";

/** `word` in small letters without its accents. Azerbaijani's own letters stay, as no English word has one. */
const plain = (word: string): string =>
  word
    .toLowerCase()
    .normalize("NFC")
    .replaceAll(/[^çğöşü]/gu, (letter) => letter.normalize("NFD").replaceAll(/\p{M}/gu, ""))
    .replaceAll("ı", "i");

/** The words a rule of sensitive-english.ts is written with. */
const wordsIn = ({ source }: RegExp): string[] =>
  source.replaceAll(/\\./g, " ").match(/[a-z]+/g) ?? [];
// Words those rules write in parts, as "pass(?:word|code)", and short names they write with dots.
const IN_PARTS = setOf(
  "password passcode passphrase identity identification government license licence driver drivers driving taxpayer expiry expires expiration number of on in no id aadhaar otp dob pin bic tax sin tin nin utr fin pan",
);
// Words of those rules and of steps which an everyday Azerbaijani word looks like: "sizə" and "hərə".
const ALIKE = setOf("size here");
const KNOWN = new Set(
  [
    ...[...ENGLISH, CARD_NAME, ...SHORT_OR_BESIDE.map(({ word }) => word)].flatMap(wordsIn),
    ...[IN_PARTS, SENDS, MOVES, ENDS, STATES, PERSONS, KEEPS, DROPS, FILES].flatMap((words) => [
      ...words,
    ]),
  ].filter((word) => /^[a-z]{2,}$/.test(word) && !ALIKE.has(word)),
);

const VOWELS = /[aeiouyə]+/g;
/** `words` by their letters with each run of vowels as one sign, so few are looked through. */
const byLetters = (words: Iterable<string>) =>
  Map.groupBy(words, (word) => word.replaceAll(VOWELS, "*"));
const HERE = byLetters(KNOWN);
/** The longer words of what each other language calls private, as "passwort" and "nacimiento". */
const ELSEWHERE = byLetters(
  new Set(
    LANGUAGES.filter((language) => language !== AZERBAIJANI)
      .flatMap(({ personal, documents }) => [...personal, documents])
      .flatMap((list) => plain(list).match(/\p{L}{6,}/gu) ?? [])
      // Travel, which is "səyahət" in Azerbaijani.
      .filter((word) => word !== "seyahat"),
  ),
);

function standsIn(word: string, among: typeof HERE): string[] {
  const alike = among.get(word.replaceAll(VOWELS, "*"));
  if (alike === undefined) return [];
  const vowels = word.replaceAll(/ə+/g, (run) => `[aeiouy]{1,${String(run.length)}}`);
  const shape = new RegExp(`^${vowels}$`);
  return alike.filter((known) => shape.test(known));
}
/** The words of `among`, or their plurals, that `word` is with another vowel for each "ə". */
const readAs = (word: string, among = HERE): string[] =>
  [...new Set([word, word.replace(/s$/, ""), word.replace(/[iə]es$/, "y")])].flatMap((each) =>
    standsIn(each, among),
  );

// Words an everyday Azerbaijani one looks like, as "sərt" and "dənə" do "sort" and "done", and every
// one of fewer than four letters, as "nə", "ən" and "sən" may be. Each counts by the words around it.
const isShort = (known: string): boolean =>
  known.length < 4 || /^(?:sort|done|visa|itin|nino)$/.test(known);
// A name that says all by itself, and one that does so in capitals.
const ALONE = setOf("dob pin bic otp pay");
const ALONE_IN_CAPITALS = setOf("sin tin nin utr");
// English words that Azerbaijani writes too, as "son", which means "last".
const SHARED = setOf(
  "bank data email format internet link mr ms plan problem region son sport status test video",
);
const isEnglishOnly = (word: string): boolean =>
  word.length > 1 && (isEnglishWord(word) || KNOWN.has(word)) && !SHARED.has(word);

const isKnown = (word: string): boolean => readAs(word).length > 0;
const isLong = (word: string): boolean => readAs(word).some((known) => !isShort(known));
// No English word and its neighbour are longer together, so a longer one is not parted.
const LONGEST = 40;
// A deposit and a parent, whose forms read as "omani" or "valid" and a short word.
const NEVER_GLUED = /^(?:əmanət|vəli)/;
/** Whether `word` is two known words in one, as "pəssportnumber" is, or has an "of" between them. */
const isGlued = (word: string): boolean =>
  word.length > 6 &&
  word.length <= LONGEST &&
  !NEVER_GLUED.test(word) &&
  Array.from(word, (_, at) => [word.slice(0, at), word.slice(at)] as const).some(
    ([first, rest]) =>
      isKnown(first) &&
      [rest, rest.replace(/^[oə]f/, "")].some(
        (last) => isKnown(last) && (isLong(first) || isLong(last)),
      ),
  );

const WORD = /[\p{L}\p{M}]+/gu;
// Where a word starts inside another by its capital, as in "PəssportNumber".
const CAPITAL = /(?<=\p{Ll})(?=\p{Lu})/gu;

function hides(words: readonly string[], at: number): boolean {
  const written = words[at] ?? "";
  if (!/[əƏ]/.test(written)) return false;
  const word = plain(written);
  const known = readAs(word);
  if (known.length === 0) return isGlued(word) || readAs(word, ELSEWHERE).length > 0;
  if (isLong(word)) return true;
  const around = [words[at - 1], words[at + 1]].filter((each) => each !== undefined).map(plain);
  if (around.length > 0) return around.every(isEnglishOnly);
  return known.some(
    (each) => ALONE.has(each) || (ALONE_IN_CAPITALS.has(each) && written === written.toUpperCase()),
  );
}

/** Whether an "ə" in `text` stands for a vowel of an English word the guard's rules know. */
export const hidesAWord = (text: string): boolean =>
  /[əƏ]/.test(text) &&
  [text, text.replaceAll(CAPITAL, " ")].some((each) => {
    const words = each.match(WORD) ?? [];
    return words.some((_, at) => hides(words, at));
  });
