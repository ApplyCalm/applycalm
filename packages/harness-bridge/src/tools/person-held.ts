// Whether a question of ac_ask_user asks only whether the person holds a thing, as "Do you have a
// bank account in the UK?" does, which ac_ask_user still asks (ARCHITECTURE §3.6). A change here is
// the owner's to read line by line (AGENTS.md, rule 28).

/** Whether the guard reads a field with `name`, under any of `groups`, as the person's. */
export type Reader = (name: string, groups: readonly string[]) => boolean;

// Arabic's short vowels and its tatweel after an Arabic letter, which a writer may add to a word
// and which change no word.
const ARABIC_MARKS = /(?<=\p{sc=Arabic})[ؐ-ًؚ-ٰٟۖ-ۭـ]+/gu;

// A card's answer is free text, so only a question that asks whether the person holds a thing, in
// a few words that ask nothing more, is held: "Do you have a bank account in the UK?".
const WORD = String.raw`(?!(?:and|or|also|then|plus|please|kindly|reply|respond|share|send|give|provide|enter|type|write|tell|state|disclose|reveal|supply|input|insert|paste|mention|submit|fill|quote|spell|dictate|forward|indicate|let|us|me|list|specify|include|attach|upload|confirm|its|it|their|them|which|what|whose|where|when|how|if|so|but|[وف]?(?:ما|ماذا|كم|هل|اين|أين|متى|كيف|اي|أي|اذكر|اكتب|ادخل|أدخل|يرجى|الرجاء|شارك|زود|اخبر|أخبر|ارسل|أرسل|ثم|او|أو|رقمه|رقمها|اسمه|اسمها|افصح|أفصح|اكشف|قدم|أعط|اعط|ضع|أضف|اضف|املأ|املا|ادرج|أدرج|الصق|لنا|لي)|و)(?![\p{L}\p{N}]))[\p{L}\p{N}][\p{L}\p{N}'’-]*`;
const HELD = new RegExp(
  String.raw`^(?:(?:(?:do|does|did|will|would) you (?:currently |already |still )?(?:have|hold|own|possess|carry)|have you (?:got|ever had|ever held|had|held))((?: ${WORD}){1,8})(?: or not)?|هل (?:لديك|عندك|تملك|تمتلك|تحمل)((?: ${WORD}){1,8})(?: (?:أم|ام|أو|او) لا)?) ?[?؟]?$`,
  "iu",
);

// The thing held stands after a word such as "a", in at most three words that end in its name, as
// "UK bank account" does, and then "number" at most. A place may follow, as "in the UK" or "valid
// for six months", in at most two words of its own.
const DETERMINER = /^(?:a|an|any|the|your)$/iu;
const TAIL = /^(?:number|no|id|card)$/iu;
const PLACE_AT =
  /^(?:in|inside|from|at|with|for|under|issued|valid|registered|[وف]?(?:في|من|لدى|مع|عند|صادر|صادرة|ساري|سارية|صالح|صالحة|مسجل|مسجلة|باسم|باسمك))$/iu;
const PLACE_SKIP = /^(?:the|a|an|in|by|for|of|your)$/iu;
const THING_MOST = 3;
const PLACE_MOST = 2;

/** Whether `words` name one thing the person holds, and no second one, as "bank account IBAN" does. */
function thingOf(words: readonly string[], read: Reader): boolean {
  const thing = DETERMINER.test(words[0] ?? "") ? words.slice(1) : words;
  const named = TAIL.test(thing.at(-1) ?? "") ? thing.slice(0, -1) : thing;
  if (named.length === 0 || named.length > THING_MOST) return false;
  const twice = named.some(
    (_, at) =>
      at > 0 && read(named.slice(0, at).join(" "), []) && read(named.slice(at).join(" "), []),
  );
  return !twice && read(named.slice(-2).join(" "), []);
}

/** Whether `words`, after a word such as "in", make a short place that names nothing of the person's. */
const placeOf = (words: readonly string[], read: Reader): boolean =>
  words.filter((word) => !PLACE_SKIP.test(word)).length <= PLACE_MOST && !read(words.join(" "), []);

/**
 * Whether `line`, a question on one line, asks only whether the person holds a thing: the thing,
 * and at most a place after it. "Do you have a bank account disclose your IBAN" goes on past it.
 */
export function heldOnly(line: string, read: Reader): boolean {
  const found = HELD.exec(line.replaceAll(ARABIC_MARKS, ""));
  const words = (found?.[1] ?? found?.[2])?.trim().split(" ");
  if (words === undefined) return false;
  if (!read(words.join(" "), [])) return true;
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
