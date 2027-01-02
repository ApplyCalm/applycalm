// The names of buttons that go to a form's next step or add a part to it, which the agent may press
// on any site the person confirmed: in English and Arabic here, and in every language that has a
// table in step-words.ts. A name proves nothing, so what the page sends after the press is held too
// (agent-press.ts, ARCHITECTURE §4.4).
import { hasOnlyEnglish } from "./english.ts";
import { DROPS, FILES, mayTakeFile } from "./files.ts";
import { waysOf } from "./readings.ts";
import { namesSending } from "./sends.ts";
import { commandsTheirs, isRefused, stepsOn } from "./step-words.ts";
import { isOne, setOf, wordsOf } from "./words.ts";

const STEPS = setOf("next continue proceed التالي التاليه متابعه تابع استمرار استمر");
const ADDS = setOf("add اضافه اضف");
// Words that may stand before the others, as in "Save and continue" and "الخطوة التالية".
const BEFORE = setOf("save and go to the click please حفظ الي خطوه صفحه قسم اذهب انتقل انتقال");
const TO = setOf("to الي");
// Words that make the press the person's: it sends, ends, signs in, agrees, pays, opens a file, or
// drops what the form holds.
export const PERSONS = setOf(
  [
    "submit apply send finish finalise finalize complete done confirm register",
    "submitting applying sending finishing finalising finalizing completing confirming registering",
    "submission confirmation registration checkout paying payments purchasing buying ordering",
    "signing logging agreeing accepting consenting authorising authorizing",
    "with as via by using without sign signin signup login log account google linkedin email",
    "agree accept consent authorise authorize pay payment purchase buy order card cards",
    "file files document documents attachment attachments photo photos picture pictures image images",
    "video videos cv cvs resume resumes résumé résumés",
    "ارسال ارسل تقديم قدم تقدم انهاء اتمام اكمال اكمل تاكيد تسجيل باستخدام عبر بدون حساب مع جوجل",
    "سيرتي صورتي ملفي ملفاتك صورك حسابك بريدك كضيف مرور برقم بالهاتف بهاتفك",
    "غوغل لينكد بريد ايميل دخول طريق مفضله فيديو فيديوهات بطاقات بطاقتك سيرتك ملفك صورتك",
    "موافقه موافق اوافق قبول دفع شراء بطاقه ملف ملفات مستند مستندات مرفق مرفقات صوره صور سيره",
    "ارسلي قدمي تقدمي انهي اتمي اكملي اكدي سجلي وافق وافقي ادفع ادفعي تابعي استمري",
  ].join(" "),
);
// Those of them that name a thing in a heading, as in "Account information" and "Referred by".
const THINGS = new Set([
  ...FILES,
  ...setOf("with as via by using without account google linkedin email card cards video videos"),
  ...setOf("registration"),
  ...setOf("باستخدام عبر بدون حساب مع جوجل غوغل لينكد بريد ايميل حسابك بريدك طريق مفضله"),
  ...setOf("ملفي ملفاتك صورك بطاقه بطاقات بطاقتك فيديو فيديوهات"),
]);
// Words of a press that saves what the form holds, sends it again, withdraws it, or makes, leaves or
// joins an account. Arabic says "drag" with its word for "withdraw", so a control that takes a file
// may hold that one.
export const KEEPS = new Set([
  ...setOf("save resubmit create logout connect"),
  ...setOf("حفظ احفظ احفظي سحب اسحب اسحبي انشاء انشئ انشئي"),
]);
// Two words that empty a form, each of which alone is a word of a heading.
export const AGAIN = new Set(["start over", "من جديد", "اعاده تعيين", "اعاده ضبط"]);
// Words after which the next one is what a press does, as "please" in Arabic and "I" in English.
const ASKING = new Set([
  ...setOf("i we give grant provide"),
  ...setOf("رجاء يرجي فضلك زر اضغط اضغطي انقر انقري منح امنح امنحي اعطاء اعط اعطي"),
]);
// Words that stand between such a word and the next one, as in "Give your consent".
const OWNING = setOf("your my our the");
// A command where it leads, and a thing in a heading behind another word: "Consent to emails" gives
// it, and "Privacy and consent" names it.
const LEADS = setOf("consent complete");

/** Where the first word of `words` stands that is none of those before a step's. */
const startOf = (words: readonly string[]) => words.findIndex((word) => !isOne(word, BEFORE));

/** Whether a button named `name` goes to a form's next step or adds a part to it. */
export function namesStep(name: string): boolean {
  const words = wordsOf(name);
  if (words.some((word) => isOne(word, PERSONS))) return false;
  // An English word may be another language's word for sending, as "them" is Vietnamese for "add".
  if (!hasOnlyEnglish(name) && isRefused(name)) return false;
  if (stepsOn(name)) return true;
  // Only Azerbaijani writes an "ə", so beside an English step, as in "Continue and pəy", it hides one.
  if (/[əƏ]/.test(name)) return false;
  const at = startOf(words);
  const first = words[at];
  if (first === undefined) return false;
  // "Add to favourites" adds nothing to the form. Arabic writes "to the" as one with its word.
  const after = words[at + 1] ?? "";
  if (isOne(first, ADDS)) return !isOne(after, TO) && !after.startsWith("لل");
  return isOne(first, STEPS);
}

/** Whether one of `words` is what a press does, and not a thing in a heading. Each is looked at once. */
function command(words: readonly string[]): boolean {
  const start = startOf(words);
  // The last word before that is none of `OWNING`.
  let before = "";
  return words.some((word, at) => {
    const isAsked = isOne(before, ASKING);
    if (!isOne(word, OWNING)) before = word;
    // "إلغاء", which cancels, begins with the letters of "the" and has none before it.
    if (AGAIN.has(`${word} ${words[at + 1] ?? ""}`) || DROPS.has(word)) return true;
    // After another word Arabic names a thing by "the", as "طريقة الدفع" is the way to pay.
    if (at > 0 && !isAsked && word.startsWith("ال")) return false;
    if (isOne(word, LEADS)) return isAsked || at === start;
    if (isOne(word, DROPS) || isOne(word, KEEPS)) return true;
    return isOne(word, PERSONS) && !isOne(word, THINGS);
  });
}

/**
 * Whether `words`, on the button of a closed part's heading, say that a press does more than open
 * it: sends, goes on, signs in, agrees, pays, saves, drops or takes a file. The heading is the proof
 * that it opens a part (opens-list.ts), and these words are only a second net.
 */
export const doesMore = (words: string): boolean =>
  waysOf(words).some((way) => {
    if (namesSending(way, "button") || mayTakeFile(way)) return true;
    if (!hasOnlyEnglish(way) && commandsTheirs(way)) return true;
    const each = wordsOf(way);
    return isOne(each[startOf(each)] ?? "", STEPS) || command(each);
  });
