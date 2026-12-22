// The names of buttons that go to a form's next step or add a part to it, in English and Arabic,
// which the agent may press on any site the person confirmed. A name proves nothing, so what the
// page sends after the press is held too (agent-press.ts, ARCHITECTURE §4.4).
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
    "with as via by using without sign signin signup login log account google linkedin email",
    "agree accept consent authorise authorize pay payment purchase buy order card cards",
    "file files document documents attachment attachments photo photos picture pictures image images",
    "video videos cv cvs resume resumes résumé résumés",
    "ارسال ارسل تقديم قدم تقدم انهاء اتمام اكمال اكمل تاكيد تسجيل باستخدام عبر بدون حساب مع جوجل",
    "غوغل لينكد بريد ايميل دخول طريق مفضله فيديو فيديوهات بطاقات بطاقتك سيرتك ملفك صورتك",
    "موافقه موافق اوافق قبول دفع شراء بطاقه ملف ملفات مستند مستندات مرفق مرفقات صوره صور سيره",
  ].join(" "),
);

/** Whether a button named `name` goes to a form's next step or adds a part to it. */
export function namesStep(name: string): boolean {
  const words = wordsOf(name);
  if (words.some((word) => isOne(word, PERSONS))) return false;
  const at = words.findIndex((word) => !isOne(word, BEFORE));
  const first = words[at];
  if (first === undefined) return false;
  // "Add to favourites" adds nothing to the form.
  if (isOne(first, ADDS)) return !isOne(words[at + 1] ?? "", TO);
  return isOne(first, STEPS);
}
