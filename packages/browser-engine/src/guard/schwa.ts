// Azerbaijani's "ə", which its forms write in most of their words. The guard takes it for a letter
// like any other, as the owner chose on 2027-01-02, and reads it as an "e" (fold.ts). No other
// language here writes it, so where it stands in for a vowel of a word the guard's rules know, as in
// "Pəssport" and "Enviər", the text is an odd one (odd.ts). A step's button with an "ə" goes on only
// by the table of a language that knows each of its words, and by none of the English ones (steps.ts).
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { isEnglishWord } from "./english.ts";
import { DROPS, FILES, TAKES } from "./files.ts";
import { LANGUAGES } from "./languages/all.ts";
import { AZERBAIJANI } from "./languages/azerbaijani.ts";
import { CARD_NAME, ENGLISH, SHORT_OR_BESIDE } from "./sensitive-english.ts";
import { ENDS, MOVES, SENDS, STATES } from "./sends.ts";
import { AGAIN, KEEPS, PERSONS } from "./steps.ts";
import { setOf } from "./words.ts";

const bare = (text: string): string => text.normalize("NFD").replaceAll(/\p{M}/gu, "");
/** `word` in small letters without its accents, but with the letters that Azerbaijani writes. */
const plain = (word: string): string =>
  word
    .toLowerCase()
    .normalize("NFC")
    .replaceAll(/[^çğöşü]+/gu, bare)
    .replaceAll("ı", "i")
    .replaceAll(/ə+/g, "ə");

/** The words a rule of sensitive-english.ts is written with. */
const wordsIn = ({ source }: RegExp): string[] =>
  source.replaceAll(/\\./g, " ").match(/[a-z]{3,}/g) ?? [];
// Words those rules write in parts, as "pass(?:word|code)", with dots, or of two letters.
const IN_PARTS = setOf(
  "password passcode passphrase identity identification government license licence driver drivers driving gov govt acc acct aadhar kuwait oman bahrain taxpayer expiry expires expiration number of on in no id aadhaar otp dob pin bic tax sin tin nin utr fin pan",
);
const PRIVATE = new Set([
  ...[...ENGLISH, CARD_NAME, ...SHORT_OR_BESIDE.map(({ word }) => word)].flatMap(wordsIn),
  ...IN_PARTS,
]);
const PRESSES = [SENDS, MOVES, ENDS, STATES, PERSONS, KEEPS, DROPS, FILES, TAKES];
const KNOWN = new Set(
  [
    ...PRIVATE,
    ...PRESSES.flatMap((words) => [...words]),
    ...[...AGAIN].join(" ").split(" "),
  ].filter((word) => /^[a-z]{2,}$/.test(word)),
);

const VOWELS = /[aeiouyə]+/g;
/** `words` by their letters with each run of vowels as one sign, so few are looked through. */
const byLetters = (words: Iterable<string>) =>
  Map.groupBy(words, (word) => word.replaceAll(VOWELS, "*"));

/** Whether `word` is `known` with an "ə" for one vowel or two, as "agrə" is "agree". */
function fits(word: string, known: string): boolean {
  if (word.length > known.length) return false;
  if (word === "") return known === "";
  const rest = word.slice(1);
  if (!word.startsWith("ə")) return word[0] === known[0] && fits(rest, known.slice(1));
  return (
    /^[aeiouy]/.test(known) &&
    (fits(rest, known.slice(1)) || (/^[aeiouy]{2}/.test(known) && fits(rest, known.slice(2))))
  );
}

type Words = ReturnType<typeof byLetters>;
const HERE = byLetters(KNOWN);
/** The words of `among`, or their plurals, that `word` is with another vowel for each "ə". */
const readAs = (word: string, among: Words = HERE): string[] =>
  [...new Set([word, word.replace(/s$/, ""), word.replace(/[iə]es$/, "y")])].flatMap(
    (each) => among.get(each.replaceAll(VOWELS, "*"))?.filter((known) => fits(each, known)) ?? [],
  );

const longOf = (lists: readonly (string | readonly string[])[]): string[] =>
  lists.flat().flatMap((list) => plain(list).match(/\p{L}{5,}/gu) ?? []);
const { personal, documents, sends, refuses } = AZERBAIJANI;
// Words of other languages that Azerbaijani writes too, or has one that looks so: travel, a
// transfer, a notebook, "from you", information, safety, a payment, a credit and a debit.
const ALIKE = setOf("seyahat oturma daftar senden sende bilgiler güvenlik ödeme kredito debeto");
/** The longer words of each other language for what is private and what a press does, as "enviar". */
const ELSEWHERE = (() => {
  const words = byLetters(
    new Set(
      LANGUAGES.filter((language) => language !== AZERBAIJANI)
        .flatMap((language) =>
          longOf([language.personal, language.documents, language.sends, language.refuses]),
        )
        .filter((word) => !ALIKE.has(word)),
    ),
  );
  // Azerbaijani's own table has its "göndər", which is Turkish's "gönder".
  const own = new Set(
    longOf([personal, documents, sends, refuses])
      .filter((word) => word.includes("ə"))
      .flatMap((word) => readAs(word, words)),
  );
  return byLetters([...words.values()].flat().filter((word) => !own.has(word)));
})();

/** Whether `word` is a longer private word. Azerbaijani words start as some do, as "sərtin" and "Fələstin". */
const isLong = (word: string): boolean =>
  readAs(word).some(
    (known) =>
      known.length > 3 && PRIVATE.has(known) && !/^(?:sort|visa|itin|nino|files?)$/.test(known),
  );
/** Whether `part` is a known word with an "ə" in it that is too long to be there by chance, as "səbmit". */
const standsOut = (part: string): boolean =>
  part.length > 5 && part.includes("ə") && readAs(part).length > 0;
// No two known words are longer together, so a longer word is not parted.
const LONGEST = 30;
// A deposit, a parent and a mine, whose forms read as "omani", "valid" or "media" and a short word.
const NEVER_GLUED = /^(?:əmanət|vəli|mədən)/;
/**
 * Whether `word` is two known words in one, as "pəssportnumber" is, or has an "of" between them, or
 * starts or ends with one that stands out, as "userpəssword" does.
 */
const isGlued = (word: string): boolean =>
  word.length > 6 &&
  word.length <= LONGEST &&
  !NEVER_GLUED.test(word) &&
  Array.from(word, (_, at) => [word.slice(0, at), word.slice(at)] as const).some(
    ([first, rest]) =>
      standsOut(first) ||
      standsOut(rest) ||
      (readAs(first).length > 0 &&
        [rest, rest.replace(/^[oə]f/, "")].some(
          (last) => readAs(last).length > 0 && (isLong(first) || isLong(last)),
        )),
  );

// The longer words Azerbaijani writes every day which look like a known one, as "sən" does like
// "sin". Each counts by the words around it, as every word of two letters does.
const EVERYDAY = setOf("nənə sən bəy sərt sizə hərə əməl vədə");
const isEveryday = (word: string): boolean => word.length === 2 || EVERYDAY.has(word);
// English words that Azerbaijani writes too, as "son", which means "last".
const SHARED = setOf(
  "bank cv data email format ideal internet it link linkedin model mr ms normal pdf plan problem real region son sport status test variant video",
);

/** Whether an "ə" stands for a vowel of a known word in `written`, whatever stands around it. */
function hidesOne(written: string): boolean {
  if (!/[əƏ]/.test(written)) return false;
  const word = plain(written);
  // No language mixes its small and its great letters so, as "SəN" does.
  if (isEveryday(word)) return /\p{Ll}\p{Lu}/u.test(written);
  if (readAs(word).length > 0 || readAs(word, ELSEWHERE).length > 0 || isGlued(word)) return true;
  const unmarked = bare(word);
  return (
    unmarked !== word &&
    [HERE, ELSEWHERE].some((among) => readAs(unmarked, among).some(({ length }) => length > 5))
  );
}

/** What a word around one of every day is: a plain English one, one that both languages write, or none of them. */
type Kind = "english" | "shared" | "other";

/** Whether the word `at` is one Azerbaijani writes every day, but stands among English words. */
function hidesAmong(words: readonly string[], at: number, kindOf: (word: string) => Kind): boolean {
  const written = words[at] ?? "";
  const word = plain(written);
  if (!isEveryday(word) || !readAs(word).some(({ length }) => length === word.length)) return false;
  // "SƏN" alone is a number of Canada's and not "you".
  if (words.length === 1) return word === "sən" && written === written.toUpperCase();
  const around = [...words.slice(Math.max(at - 2, 0), at), ...words.slice(at + 1, at + 3)];
  const kinds = new Set(around.map(kindOf));
  return kinds.has("english") && !kinds.has("other");
}

/** `of`, asked once for each word, as a page may repeat one many thousand times. */
function once<T>(of: (word: string) => T): (word: string) => T {
  const known = new Map<string, T>();
  return (word) => {
    const answer = known.get(word) ?? of(word);
    known.set(word, answer);
    return answer;
  };
}

const WORD = /[\p{L}\p{M}]+/gu;
// Where a word starts inside another by its capital, as in "PəssportNumber".
const CAPITAL = /(?<=\p{Ll})(?=\p{Lu})/gu;

/** Whether an "ə" in `text` stands for a vowel of a word the guard's rules know. */
export function hidesAWord(text: string): boolean {
  if (!/[əƏ]/.test(text)) return false;
  const hides = once(hidesOne);
  const kindOf = once((written): Kind => {
    const word = plain(written);
    if (SHARED.has(word)) return "shared";
    return isEnglishWord(word) || KNOWN.has(word) ? "english" : "other";
  });
  return [...new Set([text, text.replaceAll(CAPITAL, " ")])].some((each) => {
    // A single letter is no word, as those of "e.g." are not.
    const words = (each.match(WORD) ?? []).filter((word) => word.length > 1);
    return words.some((word, at) => hides(word) || hidesAmong(words, at, kindOf));
  });
}
