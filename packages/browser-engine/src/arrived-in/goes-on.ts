// Whether a button that names where it leads, as "Continue to questionnaire" does, goes on with an
// application. Every goal does, but for the few places that end it: a home page, the jobs, an
// account and a list of applications. English and Arabic are here, the others in their tables.

/** The words of such a button in one language, each a pattern over words as its reader gives them. */
export interface GoesOn {
  /** What stands before the goal, as "continue to" does, and what stands after it. */
  readonly goes?: string;
  readonly goesLast?: string;
  /** Small words around a place, as in "back to all our jobs". */
  readonly to: string;
  /** The places that end the form. */
  readonly ends: string;
}

const whole = (source: string) => new RegExp(`^(?:${source})$`, "u");

/** Where a button of these words leads, by `of`, or nothing when it names no goal. */
export type Leads = (words: string) => "on" | "ends" | undefined;

/** The reader of `of`, over words with `gap` between two of them. */
export function goesOnBy({ goes, goesLast, to, ends }: GoesOn, gap: "" | " " = " "): Leads {
  const leads = [
    ...(goes === undefined ? [] : [whole(`(?:${goes})${gap}(.+)`)]),
    ...(goesLast === undefined ? [] : [whole(`(.+?)${gap}(?:${goesLast})`)]),
  ];
  const place = whole(`(?:(?:${to})${gap})*(?:${ends})(?:${gap}(?:${to}))*`);
  return (words) => {
    const goals = leads.flatMap((lead) => lead.exec(words)?.[1] ?? []);
    if (goals.length === 0) return undefined;
    return goals.some((goal) => place.test(goal)) ? "ends" : "on";
  };
}

const EN: GoesOn = {
  goes: "(?:save (?:and )?)?(?:continue|proceed|advance|move on|go(?= (?:on )?to ))",
  to: "to|on|onto|with|back|the|a|your|my|our|all|more|other|open|similar|for|at|now|and|browse|browsing|search|searching|explore|exploring|view|viewing|see|find|look|looking",
  ends: "home(?: ?page)?|(?:main|start) page|(?:company )?(?:web ?)?site|careers?(?: (?:site|page|portal|home))?|jobs?(?: (?:site|page|portal|board|list|lists|listing|listings|search|posting|openings))?|openings|vacancies|positions|roles|browsing|searching|search(?: results)?|account|dashboard|top|(?:main )?content|applications|application (?:history|list)",
};
const AR: GoesOn = {
  goes: "(?:حفظ )?و?(?:ال|لل)?(?:متابعه|استمرار|انتقال|ذهاب|مواصله)|(?:حفظ )?و?(?:تابع|استمر|انتقل|اذهب|واصل)",
  to: "الي|مع|في|علي|من|عن|جميع|كل|باقي|المزيد|اخري|الاخري|المتاحه|الشاغره|الخاص|الخاصه|بك|بي|بنا|تصفح|البحث|عرض|استعراض",
  ends: "(?:الصفحه )?الرئيسيه|الموقع(?: الالكتروني)?|موقعنا|موقع الشركه|(?:صفحه|موقع|بوابه|قائمه) (?:الوظائف|التوظيف)|(?:ال)?وظائف(?:نا)?|الوظيفه|التصفح|تصفح|البحث|حسابي|حسابك|الحساب|طلباتي|طلباتك|الطلبات|(?:قائمه|سجل) (?:الطلبات|طلباتي|طلباتك)",
};
/** The readers of English and Arabic, over words as `wordsOf` gives them. */
export const ENGLISH_ARABIC: readonly Leads[] = [goesOnBy(EN), goesOnBy(AR)];
