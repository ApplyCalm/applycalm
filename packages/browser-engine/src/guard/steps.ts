// The names of buttons that go to a form's next step or add a part to it, which the agent may press
// on any site the person confirmed: in English and Arabic here, and in every language that has a
// table in step-words.ts. A name proves nothing, so what the page sends after the press is held too
// (agent-press.ts, ARCHITECTURE §4.4).
import { hasOnlyEnglish } from "./english.ts";
import { isRefused, stepsOn } from "./step-words.ts";
import { isOne, setOf, wordsOf } from "./words.ts";

const STEPS = setOf("next continue proceed التالي التاليه متابعه تابع استمرار استمر");
const ADDS = setOf("add اضافه اضف");
// Words that may stand before the others, as in "Save and continue" and "الخطوة التالية".
const BEFORE = setOf("save and go to the click please حفظ الي خطوه صفحه قسم اذهب انتقل انتقال");
const TO = setOf("to الي");
// Words that make the press the person's: it sends, ends, signs in, agrees, pays, opens a file, or
// drops what the form holds.
const PERSONS = setOf(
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
  ].join(" "),
);

/** Whether a button named `name` goes to a form's next step or adds a part to it. */
export function namesStep(name: string): boolean {
  const words = wordsOf(name);
  if (words.some((word) => isOne(word, PERSONS))) return false;
  // An English word may be another language's word for sending, as "them" is Vietnamese for "add".
  if (!hasOnlyEnglish(name) && isRefused(name)) return false;
  if (stepsOn(name)) return true;
  const at = words.findIndex((word) => !isOne(word, BEFORE));
  const first = words[at];
  if (first === undefined) return false;
  // "Add to favourites" adds nothing to the form. Arabic writes "to the" as one with its word.
  const after = words[at + 1] ?? "";
  if (isOne(first, ADDS)) return !isOne(after, TO) && !after.startsWith("لل");
  return isOne(first, STEPS);
}
