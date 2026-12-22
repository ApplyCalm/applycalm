// The names of buttons that send an application or move it on, in English and Arabic. A page may
// say of any button that it is on or off, and a script's request shows as no form, so a button
// with such a name never counts as an answer (ARCHITECTURE §4.4).

const setOf = (words: string): ReadonlySet<string> => new Set(words.split(" "));

const SENDS = setOf("submit apply send ارسال ارسل تقديم قدم تقدم");
const MOVES = setOf(
  "next continue proceed finish finalise finalize done register التالي متابعه تابع استمرار استمر انهاء اتمام",
);
// Words that end a step when a button says no more, as "Save" and "Confirm" do.
const ENDS = setOf("save review confirm حفظ مراجعه تاكيد");
// Words before the others, as in "Quick apply" and "Save and continue".
const BEFORE = setOf(
  "quick easy instant save review confirm agree accept sign and please click tap to حفظ مراجعه تاكيد موافقه",
);
// Words after a move, as in "Next step". "Next week" is an answer.
const AFTER = setOf("now step page section application to and الان الخطوه الصفحه الطلب التقديم الي");
// "Does not apply" is an answer, and "Send me news" agrees to messages.
const NOT = setOf("not never don doesn didn لا لم لن");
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

/**
 * Whether a control of `role` named `name` sends an application or moves it on, as "Submit" and
 * "Next" do. A button's name says what it does, so one that sends counts anywhere in it. A box, a
 * switch or a radio button may agree to sending in a sentence, so only its first words count.
 */
export function namesSending(name: string, role: string): boolean {
  const words = wordsOf(name);
  const from = words.findIndex((word) => !isOne(word, BEFORE));
  if (from === -1) return words.some((word) => isOne(word, ENDS));
  const [first = "", second] = words.slice(from);
  // "Complete" alone says how far a degree is, and "Complete application" sends one.
  const moves = isOne(first, MOVES) || (first === "complete" && second !== undefined);
  if (moves && (second === undefined || isOne(second, AFTER))) return true;
  if (role !== "button") return isOne(first, SENDS) && !isOne(second ?? "", ME);
  return words.some((word, at) => isOne(word, SENDS) && !isOne(words[at - 1] ?? "", NOT));
}
