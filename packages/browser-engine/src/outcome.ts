// Whether a page says that an application arrived, after the person's own press sent a form (PRD,
// Journey B step 9), by the words a person would read: English and Arabic (arrived.ts) and the
// languages of arrived-in/. A false "applied" is worse than a missed one, so all else is unclear.
import { namesSending } from "./guard/sends.ts";
import { isOne, setOf, wordsOf } from "./guard/words.ts";
import { deniesIt, type Sentence, sentencesOf, saysArrived } from "./arrived.ts";
import {
  appliesElsewhere,
  arrivedElsewhere,
  deniedElsewhere,
  movesElsewhere,
  sendsElsewhere,
} from "./arrived-in.ts";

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
  /** The name of the button the person pressed. */
  readonly pressed?: string | undefined;
}

export type Outcome = "applied" | "unclear";

const SUBMITS = setOf("submit send ارسال ارسل");
// A button that only moves on belongs to a form that goes on, as "Continue" and "Save and next" do.
const MOVES_ON =
  /^(?:save (?:and )?)?(?:next|continue|proceed)(?: (?:step|page|now|application|to (?:the )?next (?:step|page)))?$|^(?:حفظ )?و?(?:ال)?(?:تالي|متابعه|تابع|استمرار|استمر)(?: (?:الي )?(?:الخطوه|الصفحه|الطلب|التقديم)(?: التاليه)?)?$|^(?:حفظ )?(?:و?(?:الانتقال|انتقل) )?(?:الي )?(?:(?:الخطوه|الصفحه|المرحله|القسم) )?(?:التالي|التاليه)$/;

// A thank-you page may keep a box for news. More fields than these are a form that goes on.
const MOST_LEFT = 2;

/** Whether a button named `name` moves a form on: "Next", "Next: Test" or "Continue to test". */
const movesOn = (name: string): boolean =>
  [name, name.split(/[:：]/)[0] ?? ""].some((one) => MOVES_ON.test(wordsOf(one).join(" "))) ||
  movesElsewhere(name);

/** Whether `after` still shows a form to fill: one `before` had, a longer one, or its last button. */
function stillAsks(before: PageSaid, after: PageSaid): boolean {
  if (after.file || after.invalid || after.fields.length > MOST_LEFT) return true;
  // A page may keep a box for news under each of its pages, so one name in both is no sign.
  const kept = after.fields.filter((name) => name !== "" && before.fields.includes(name));
  if (kept.length > 0 && kept.length * 2 >= before.fields.length) return true;
  return after.buttons.some((name) => {
    const words = wordsOf(name);
    return words.some((word) => SUBMITS.has(word)) || sendsElsewhere(name) || movesOn(name);
  });
}

/** Whether the person pressed a button that sends an application or moves it on. */
export const pressSends = ({ pressed = "" }: PageSaid): boolean =>
  namesSending(pressed, "button") || submitsElsewhere(pressed) || movesElsewhere(pressed);

const submitsElsewhere = (name: string): boolean => sendsElsewhere(name) || appliesElsewhere(name);

const SENDS = setOf("submit apply send ارسال ارسل تقديم قدم تقدم");
// These end a form too, unless the button saves it, as "Save and finish" does.
const ENDS = setOf("finish complete confirm finalise finalize انهاء اتمام اكمال تاكيد");
const SAVES = setOf("save حفظ");
const LEAVES = setOf("later draft exit close cancel لاحقا مسوده خروج اغلاق الغاء");

/** Whether the button the person pressed sends the whole form, and does not save it or move on. */
export function pressSubmits(before: PageSaid): boolean {
  const { pressed = "" } = before;
  if (submitsElsewhere(pressed)) return true;
  if (!namesSending(pressed, "button")) return false;
  const words = wordsOf(pressed);
  const has = (of: ReadonlySet<string>) => words.some((word) => isOne(word, of));
  return !has(LEAVES) && (has(SENDS) || (has(ENDS) && !has(SAVES)));
}

/**
 * Whether `before` could send an application: its last button was pressed, on a form of more than
 * one box or a last page that only shows what was filled. One box alone is a search, a sign-up or
 * a sign-in by email.
 */
const couldApply = (before: PageSaid): boolean =>
  !before.password && pressSubmits(before) && (before.file || before.fields.length !== 1);

/**
 * What `after`, the page once a site answered, says of the form that `before` showed as the person
 * pressed. "applied" needs words the page did not show before, and the form gone. A page that asks
 * for a password signs the person in, and the next may list what they sent another day.
 */
export const outcomeOf = (before: PageSaid, after: PageSaid): Outcome =>
  couldApply(before) && !stillAsks(before, after) && givesThanks(before, after)
    ? "applied"
    : "unclear";

/**
 * Whether `after` says in new words that an application arrived, whatever button was pressed on
 * `before` and whatever `after` still asks.
 */
export function givesThanks(before: PageSaid, after: PageSaid): boolean {
  const shown = new Set(sentencesOf(before.text).map(({ words }) => words));
  const fresh = sentencesOf(after.text).filter(({ words }: Sentence) => !shown.has(words));
  if (fresh.some(deniesIt)) return false;
  const plain = fresh.some(saysArrived);
  if (!plain && !arrivedElsewhere(before.text, after.text)) return false;
  // A page may say yes in one language and no in another, so both are asked of both.
  return !deniedElsewhere(before.text, after.text, plain);
}
