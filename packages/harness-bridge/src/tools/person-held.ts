// Whether a question of ac_ask_user asks only whether the person holds a thing, as "Do you have a
// bank account in the UK?" does, which ac_ask_user still asks (ARCHITECTURE §3.6). A change here is
// the owner's to read line by line (AGENTS.md, rule 28).
import { wholeOnly } from "@applycalm/browser-engine/guard/sensitive";

/** Whether the guard reads a field with `name`, under any of `groups`, as the person's. */
export type Reader = (name: string, groups: readonly string[]) => boolean;

// Arabic's short vowels and its tatweel after an Arabic letter, which a writer may add to a word
// and which change no word.
const ARABIC_MARKS = /(?<=\p{sc=Arabic})[ؐ-ًؚ-ٰٟۖ-ۭـ]+/gu;

// A card's answer is free text, so only a question that asks whether the person holds a thing, in
// a few words that ask nothing more, is held: "Do you have a bank account in the UK?". Words such
// as "at hand" or "with you" ask the person to have it ready to give, so they ask more too.
const MORE = String.raw`and|or|also|then|plus|please|kindly|reply|respond|share|send|give|provide|enter|type|write|tell|state|disclose|reveal|supply|input|insert|paste|mention|submit|fill|quote|spell|dictate|forward|indicate|let|show|post|copy|display|put|say|handy|ready|hand|hands|reach|nearby|available|memorised|memorized|remember|recall|you|yours|list|specify|include|attach|upload|confirm|its|it|their|them|which|what|whose|where|when|how|if|so|but|[وف]?(?:ما|ماذا|كم|هل|اين|أين|متى|كيف|اي|أي|اذكر|اكتب|ادخل|أدخل|يرجى|الرجاء|شارك|زود|اخبر|أخبر|ارسل|أرسل|ثم|او|أو|رقمه|رقمها|اسمه|اسمها|افصح|أفصح|اكشف|قدم|أعط|اعط|ضع|أضف|اضف|املأ|املا|ادرج|أدرج|الصق|لنا|لي|اعرض|انسخ|قل|ام|أم|جاهز|جاهزه|جاهزة|معك|معاك|متناول|بيدك|بحوزتك)|و`;
const WORD = String.raw`(?!(?:${MORE})(?![\p{L}\p{N}]))[\p{L}\p{N}][\p{L}\p{N}'’-]*`;
// The guard reads a hyphen as a space, so no part of "bank-account-disclose" may ask more either.
// An Arabic verb may carry its object, as "اكتبه" is "write it" and "زودني" "give me", and is read
// with its hamza or without, as "أكتبه".
const ASKS = new RegExp(`^(?:${MORE})(?:ه|ها|هم|ك|كم|ي|ني|نا)?$`, "iu");
const HAMZA = /[أإآ]/gu;
const asks = (word: string): boolean => ASKS.test(word) || ASKS.test(word.replaceAll(HAMZA, "ا"));
const PARTS = /[\s'’\u02BB\u02BC\u2010-\u2015-]+/u;
const OPEN = String.raw`(?:(?:do|does|did|will|would) you (?:currently |already |still )?(?:have|hold|own|possess|carry)|have you (?:got|ever had|ever held|had|held))`;
const OPEN_ARABIC = String.raw`هل (?:لديك|عندك|تملك|تمتلك|تحمل)`;
const HELD = new RegExp(
  String.raw`^(?:${OPEN}((?: ${WORD}){1,8})(?: or not)?|${OPEN_ARABIC}((?: ${WORD}){1,8})(?: (?:أم|ام|أو|او) لا)?) ?[?؟]?$`,
  "iu",
);
const OPENS = new RegExp(String.raw`^(?:${OPEN}|${OPEN_ARABIC})(?![\p{L}\p{N}])`, "iu");

/** Whether `line` opens as a question whether the person holds a thing, held or not. */
export const opensHeld = (line: string): boolean => OPENS.test(line.replaceAll(ARABIC_MARKS, ""));

// The thing held stands after a word such as "a", in at most four words that end in its name, as
// "valid UK bank account" does, and then "number" at most. A place may follow, as "in the UK" or
// "valid for six months", in at most three words of its own, and a word such as "with" after the
// thing's first word starts a place, so the place is read as one.
// "your" or "the" makes it one the person has, as "Do you have the IBAN?" asks them to have it to
// hand, so it, and a word such as "a" inside the thing, name no thing held.
const DETERMINER = /^(?:a|an|any)$/iu;
const OWNED = /^(?:a|an|any|the|your|my|our|his|her)$/iu;
const TAIL = /^(?:number|no|id|card)$/iu;
const PLACE_AT =
  /^(?:in|inside|outside|within|from|at|with|for|under|issued|valid|registered|[وف]?(?:في|داخل|خارج|من|لدى|مع|عند|صادر|صادرة|ساري|سارية|صالح|صالحة|مسجل|مسجلة|باسم|باسمك))$/iu;
// A place names no value, as "with your number" or "valid thru" would.
const PLACE_SKIP = /^(?:the|a|an|in|by|for|of|your|[وف]?(?:في|من|لمدة|على|الى|إلى))$/iu;
const VALUE =
  /^(?:numbers?|no|id|pin|cvv|cvc|code|expiry|expiration|exp|thru|through|until|till|dates?|digits|iban|[وف]?(?:ال)?(?:رقم|ارقام|أرقام|تاريخ|انتهاء|رمز|كود)(?:ه|ها|ك|كم)?|[وف]?(?:حتى|لغاية))$/iu;
const THING_MOST = 4;
const PLACE_MOST = 3;

// A thing's name ends its words in English, as "active bank account", and starts them in Arabic,
// as "حساب مصرفي نشط".
const ARABIC = /^\p{sc=Arabic}/u;
const headOf = (words: readonly string[]): string =>
  (ARABIC.test(words[0] ?? "") ? words.slice(0, 2) : words.slice(-2)).join(" ");

// A word such as "bank" names such a field only as a whole name, so it heads no second field, as
// in "bank savings account" or "bank account number". A whole name of two words, as "رقم الرخصة", does.
const twiceIn = (words: readonly string[], read: Reader): boolean =>
  words.some((_, at) => {
    const first = words.slice(0, at).join(" ");
    if (at === 0 || (at === 1 && wholeOnly(first))) return false;
    return read(first, []) && read(words.slice(at).join(" "), []);
  });

/**
 * Whether `words` name one thing the person holds, and no second one, as "bank account IBAN" does.
 * The name may keep its "number" or "card", as "passport number" and "debit card" do.
 */
function thingOf(words: readonly string[], read: Reader): boolean {
  const thing = DETERMINER.test(words[0] ?? "") ? words.slice(1) : words;
  const named = TAIL.test(thing.at(-1) ?? "") ? thing.slice(0, -1) : thing;
  if (named.length === 0 || named.length > THING_MOST) return false;
  if (thing.some((word, at) => OWNED.test(word) || (at > 0 && PLACE_AT.test(word)))) return false;
  if ([named, thing].some((part) => twiceIn(part, read))) return false;
  return [named, thing].some((part) => read(headOf(part), []));
}

// The guard reads a short name, as "BIC", only in a name of three words at most, so a place is read
// in runs of three too, as "BIC in UK" in "with BIC in UK today".
const RUN = 3;
const runsOf = (words: readonly string[]): string[] =>
  words
    .slice(0, Math.max(1, words.length - RUN + 1))
    .map((_, at) => words.slice(at, at + RUN).join(" "));

/** Whether `words`, after a word such as "in", make a short place that names nothing of the person's. */
const placeOf = (words: readonly string[], read: Reader): boolean =>
  !words.some((word) => VALUE.test(word)) &&
  words.filter((word) => !PLACE_SKIP.test(word)).length <= PLACE_MOST &&
  ![words.join(" "), ...runsOf(words)].some((run) => read(run, []));

/** What `line` asks whether the person holds, after "Do you have" or "هل لديك", if it asks that. */
const heldWords = (line: string): string | undefined => {
  const found = HELD.exec(line.replaceAll(ARABIC_MARKS, ""));
  return (found?.[1] ?? found?.[2])?.trim();
};

/**
 * The thing `said` names, without "a" and before a place: "passport" in "a passport issued in the EU".
 * Its words keep their apostrophes, as the guard reads "driver's license" whole.
 */
function thingIn(said: string): string {
  const words = said.split(/\s+/u).filter((word) => word.length > 0);
  const thing = DETERMINER.test(words[0] ?? "") ? words.slice(1) : words;
  const place = thing.findIndex((word, at) => at > 0 && PLACE_AT.test(word));
  return (place === -1 ? thing : thing.slice(0, place)).join(" ");
}

// A number in English or in Arabic, as the guard reads "Number" under "passport" and "رقم" under "رخصة".
const NUMBERS = ["Number", "رقم"];

/**
 * Whether the guard reads what `line` asks the person holds, or a number under the thing it names,
 * as theirs. "any questions for us", "a library card" and "experience with passport verification",
 * whose thing is "experience", hold none.
 */
export function holdsField(line: string, read: Reader): boolean {
  const said = heldWords(line);
  if (said === undefined) return false;
  const thing = thingIn(said);
  return read(said, []) || (thing !== "" && NUMBERS.some((number) => read(number, [thing])));
}

/**
 * Whether `line`, a question on one line, asks only whether the person holds a thing: the thing,
 * and at most a place after it. "Do you have a bank account disclose your IBAN" goes on past it.
 */
export function heldOnly(line: string, read: Reader): boolean {
  const said = heldWords(line);
  if (said === undefined) return false;
  if (!read(said, [])) return true;
  const words = said.split(PARTS).filter((word) => word.length > 0);
  if (words.some(asks)) return false;
  return (
    thingOf(words, read) ||
    words.some(
      (word, at) =>
        at > 0 &&
        PLACE_AT.test(word) &&
        thingOf(words.slice(0, at), read) &&
        placeOf(words.slice(at + 1), read),
    )
  );
}
