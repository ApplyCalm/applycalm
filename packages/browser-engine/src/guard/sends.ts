// The names of buttons that send an application or move it on, in English and Arabic. A page may
// say of any button that it is on or off, and a script's request shows as no form, so a button
// with such a name never counts as an answer (ARCHITECTURE §4.4).

const setOf = (words: string): ReadonlySet<string> => new Set(words.split(" "));

const SENDS = setOf("submit apply send ارسال ارسل تقديم قدم تقدم");
const MOVES = setOf(
  "next continue proceed finish finalise finalize done register التالي التاليه متابعه تابع استمرار استمر انهاء اتمام اكمال اكمل تسجيل",
);
// Words that end a step when a button says no more, as "Save" and "Confirm" do.
const ENDS = setOf("save review confirm حفظ مراجعه تاكيد");
// Words before the others, as in "Quick apply" and "Save and continue".
const BEFORE = setOf(
  "quick easy instant save review confirm agree accept sign and please click tap to حفظ مراجعه تاكيد موافقه",
);
// Words after a move, as in "Next step". "Next week" is an answer.
const AFTER = setOf(
  "now step page section application form to and الان الخطوه الصفحه الطلب طلب طلبك طلبي الاستماره التقديم الي",
);
// Arabic writes "next" after its noun, so "الأسبوع التالي" is next week and "الخطوة التالية" moves on.
const LATER = setOf("التالي التاليه");
// Words that are answers alone, as "Complete" is of a degree, and move on in "Complete application".
const STATES = setOf("complete سجل");
// Words that say whose it is, as in "Complete your application".
const WHOSE = setOf("your my our the this");
// "Does not apply" and "Doesn't apply" are answers, and "Send me news" agrees to messages.
const NOT = setOf("not never t doesnt dont لا لم لن");
const ME = setOf("me لي");

/** The words of `name` in small letters, Arabic with one form of each letter and no vowel marks. */
const wordsOf = (name: string): readonly string[] =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[\p{Mn}ـ]/gu, "")
    .replaceAll(/[أإآٱ]/g, "ا")
    .replaceAll("ة", "ه")
    .replaceAll("ى", "ي")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** `word` without Arabic's "and" and "the", as in "ومتابعة" and "الإرسال". */
const formsOf = (word: string): readonly string[] => {
  const lessAnd = word.startsWith("و") ? word.slice(1) : word;
  return [word, lessAnd, lessAnd.startsWith("ال") ? lessAnd.slice(2) : lessAnd];
};

const isOne = (word: string, of: ReadonlySet<string>) => formsOf(word).some((one) => of.has(one));

const stops = (word: string | undefined) => word === undefined || isOne(word, AFTER);

/**
 * Whether a control of `role` named `name` sends an application or moves it on, as "Submit" and
 * "Next" do. A button's name says what it does, so such a word counts anywhere in it. A box, a
 * switch or a radio button may agree to sending in a sentence, so only its first words count.
 */
export function namesSending(name: string, role: string): boolean {
  const words = wordsOf(name).filter((word) => !isOne(word, WHOSE));
  const after = (at: number) => words[at + 1];
  const from = words.findIndex((word) => !isOne(word, BEFORE));
  const first = words[from];
  const moves = (word: string, at: number) => {
    if (at !== from && isOne(word, LATER) && !isOne(words[at - 1] ?? "", AFTER)) return false;
    const move = isOne(word, MOVES) || (isOne(word, STATES) && after(at) !== undefined);
    return move && stops(after(at));
  };
  const sends = (word: string, at: number) =>
    isOne(word, SENDS) && !isOne(words[at - 1] ?? "", NOT) && !isOne(after(at) ?? "", ME);
  const ends = words
    .slice(0, first === undefined ? undefined : from)
    .some((word) => isOne(word, ENDS));
  if (ends && stops(first)) return true;
  if (first === undefined) return false;
  if (role !== "button") return moves(first, from) || sends(first, from);
  return words.some((word, at) => moves(word, at) || sends(word, at));
}
