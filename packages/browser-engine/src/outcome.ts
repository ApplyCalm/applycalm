// Whether a page says that an application arrived, after the person's own press sent a form (PRD,
// Journey B step 9). It works on any site by the words a person would read, in English and Arabic.
// A false "applied" is worse than a missed one, so all that is not plain is unclear.
import { namesSending } from "./guard/sends.ts";
import { wordsOf } from "./guard/words.ts";

/** What the frames of a page show a person. No value of a field is read. */
export interface PageSaid {
  readonly text: string;
  /** The name of each field that takes an answer, or "" for one with no name. No search box. */
  readonly fields: readonly string[];
  /** Whether it asks for a password or a code sent to the person. */
  readonly password: boolean;
  readonly file: boolean;
  /** Whether the page marks a field as wrong. */
  readonly invalid: boolean;
  readonly buttons: readonly string[];
  /** The name of the button under the pointer or the focus as the person pressed. */
  readonly pressed?: string | undefined;
}

export type Outcome = "applied" | "unclear";

// Each reads a sentence in the small letters and plain Arabic letters `wordsOf` gives.
const YOURS = "(?:your|the|this) (?:job )?application";
const SAYS: readonly RegExp[] = [
  /\bthank(?:s| you)(?: (?:so|very) much)? for (?:applying|your (?:job )?application|(?:submitting|sending|completing) your (?:job )?application)\b/,
  new RegExp(
    `\\b${YOURS} (?:has been|have been|was|is|has)(?: now)?(?: successfully)?(?: been)? (?:submitted|received|sent)\\b`,
  ),
  new RegExp(`\\b(?:received|submitted|sent) ${YOURS}\\b`),
  /\bsuccessfully applied\b/,
  /^(?:job )?application(?: successfully)? (?:submitted|received|sent)(?: successfully)?$/,
  /(?:^| )(?:تم|لقد تم)(?: بنجاح)? (?:استلام|تسلم|ارسال|تقديم) (?:طلبك|طلبكم|طلب التوظيف|طلب التقديم)(?: |$)/,
  /(?:^| )(?:استلمنا|تلقينا|وصلنا|تسلمنا) (?:طلبك|طلبكم)(?: |$)/,
  /(?:^| )تم (?:التقديم|ارسال الطلب|استلام الطلب|تقديم الطلب) بنجاح(?: |$)/,
  /(?:^| )شكرا(?: لك| لكم| جزيلا)?(?: علي)? (?:لتقديمك|لتقديمكم|لتقدمك|لتقدمكم|تقديمك|تقديمكم|تقدمك|للتقديم|التقديم|تقديم طلبك|لتقديم طلبك|لارسال طلبك|ارسال طلبك)(?: |$)/,
];

// A list of the steps of hiring, or of what the person sent another day, names its steps alone.
const STAGE =
  /^(?:withdraw(?: application)?|(?:phone |first |final )?interviews?|(?:job )?offer|assessment|screening|المقابله|عرض العمل)$/;

const wordSet = (words: string): ReadonlySet<string> => new Set(words.split(" "));
// Before what the page says, these make it a condition, a denial or an old application.
const NOT_YET = wordSet(
  "once after when if until before unless whether not never no cannot already will would could should must please yet لم لن لا اذا عند عندما بعد بمجرد حين قبل حتي سوف سيتم يرجي",
);
// Right after it, these make it one.
const DEPENDS = wordSet(
  "when once if after only by before until unless without as عند عندما اذا بعد قبل بمجرد",
);
const WRONG =
  /\b(?:went wrong|try again|an error|errors|failed to|not (?:been )?(?:submitted|received|sent)|please (?:correct|fix|complete))\b|(?:^| )(?:حدث خطا|حاول مره|حاول مجددا|فشل|تعذر|يرجي تصحيح|يرجي اكمال)(?: |$)/;

// The page still asks something of the person, or the job is gone, whatever else it thanks for.
const NOT_OVER =
  /\b(?:not (?:yet )?complete|incomplete|almost (?:done|there|finished)|to (?:finish|complete)|(?:verify|confirm|activate) your|more questions|draft|step \d+ of \d+|expired|no longer|closed|enter the code|(?:could|was) not)\b|(?:^| )(?:غير مكتمل|لاكمال|لانهاء|اكمل|(?:تحقق|التحقق) من|(?:تاكيد|اكد) (?:عنوان )?بريدك|مسوده|ادخل الرمز|انتهت|مغلق|لم يعد|(?:ال)?خطوه \d+ من \d+)(?: |$)/;
// After what the page says, these make it a word of another day, another job or a copy. So does
// any number, as in a date.
const ELSEWHERE =
  /\d|\b(?:previously|before|already|another|other|different|back|incorrectly|ago|draft|to your (?:email|inbox))\b|(?:^| )(?:سابقا|مسبقا|من قبل|ك?مسوده|اخري|اخر|الي بريدك)(?: |$)/;

/** The sentences of `text` in plain letters. A line ends one too, as a heading has no full stop. */
const sentencesOf = (text: string): readonly string[] =>
  text
    .split(/[\n.!?؟:;؛]+/)
    .map((sentence) => wordsOf(sentence).join(" "))
    .filter((sentence) => sentence !== "");

/** Whether `sentence` says plainly that an application arrived. */
function saysArrived(sentence: string): boolean {
  return SAYS.some((says) => {
    const found = says.exec(sentence);
    if (found === null) return false;
    const before = sentence.slice(0, found.index).split(" ");
    const rest = sentence.slice(found.index + found[0].length).trim();
    const [next = ""] = rest.split(" ");
    const depends = before.some((word) => NOT_YET.has(word)) || DEPENDS.has(next);
    return !depends && !ELSEWHERE.test(rest);
  });
}

const SUBMITS = wordSet("submit send ارسال ارسل");

// A thank-you page may keep a box for news. More fields than these are a form that goes on.
const MOST_LEFT = 2;

/** Whether `after` still shows a form to fill: one `before` had, a longer one, or its last button. */
function stillAsks(before: PageSaid, after: PageSaid): boolean {
  if (after.file || after.invalid || after.fields.length > MOST_LEFT) return true;
  // A page may keep a box for news under each of its pages, so one name in both is no sign.
  const kept = after.fields.filter((name) => name !== "" && before.fields.includes(name));
  if (kept.length > 0 && kept.length * 2 >= before.fields.length) return true;
  return after.buttons.some((name) => wordsOf(name).some((word) => SUBMITS.has(word)));
}

/**
 * Whether `before` could send an application: a form of more than one box, or a last page that only
 * shows what was filled. One box alone is a search, a sign-up or a sign-in by email.
 */
const couldApply = (before: PageSaid): boolean =>
  !before.password &&
  (before.file || before.fields.length > 1 || (before.fields.length === 0 && pressSends(before)));

/**
 * What `after`, the page once a site answered, says of the form that `before` showed as the person
 * pressed. "applied" needs words the page did not show before, and the form gone. A page that asks
 * for a password signs the person in, and the next may list what they sent another day.
 */
export function outcomeOf(before: PageSaid, after: PageSaid): Outcome {
  if (!couldApply(before) || stillAsks(before, after)) return "unclear";
  const shown = new Set(sentencesOf(before.text));
  const fresh = sentencesOf(after.text).filter((sentence) => !shown.has(sentence));
  const denies = [WRONG, STAGE, NOT_OVER];
  if (fresh.some((sentence) => denies.some((words) => words.test(sentence)))) return "unclear";
  return fresh.some(saysArrived) ? "applied" : "unclear";
}

/** Whether the person pressed a button that sends an application or moves it on. */
export const pressSends = ({ pressed = "" }: PageSaid): boolean => namesSending(pressed, "button");
