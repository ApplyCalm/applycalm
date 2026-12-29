// Whether a sentence of a page, in English or Arabic, tells of trouble with the sending, or of a
// sending that goes on still, for arrived.ts. The words are in the plain letters `wordsOf` gives.

// What the person sends. A mail about it may be on its way with nothing wrong.
const SENT =
  "(?:application|submission|form|answers|cv|resume|file|files|documents?|information|details)";
const TROUBLE = "(?:problems?|issues?|trouble|difficulty|difficulties)\\b";
const SO_FAR = "(?:(?:are|re|have|ve|just|also|currently|unfortunately|seem to be|seem to have) )";

// What the company works on, as "big problems we solve". "Issues you need to fix" are the form's.
const NOT_OURS = "(?! (?:we|you(?! (?:need|must|have|should))|to|worth)\\b)";

const TROUBLED: readonly RegExp[] = [
  new RegExp(
    `\\b${TROUBLE} (?:(?:while|when|with|in) )?(?:submitting|sending|processing|receiving|uploading|saving|completing)(?: (?:your|the|this|it|${SENT})\\b|$)`,
    "g",
  ),
  new RegExp(`\\b${TROUBLE} with (?:your|the|this) (?:\\w+ )?(?:${SENT}|upload|request)\\b`, "g"),
  new RegExp(
    `\\bthere (?:was|is|were|are|(?:has|have) been|seems to (?:be|have been)|appears to (?:be|have been)) (?:\\w+ ){0,3}${TROUBLE}${NOT_OURS}`,
    "g",
  ),
  new RegExp(
    `\\bwe ${SO_FAR}{0,3}(?:had|having|hit|hitting|ran into|run into|running into|encountered|encountering|experienced|experiencing) (?:\\w+ ){0,3}${TROUBLE}${NOT_OURS}`,
    "g",
  ),
  new RegExp(`\\b${TROUBLE} (?:has |have )?(?:occurred|happened|arose|arisen|came up)\\b`, "g"),
  /\bsomething (?:is|was|looks|seems) wrong\b/g,
  /\btimed out\b|\b(?:submission|request|connection|upload|session) time ?out\b/g,
  /\blost (?:the|your|our) connection\b/g,
  /\b(?:submission|upload|sending|connection) (?:was |has been |is )?(?:interrupted|cancell?ed|aborted|lost|stopped)\b/g,
];
// Up to the trouble, these make it one that may come, none, or one the page helps with. "If you see
// this message" is no condition, and neither is one that "as", "but" or "because" ends.
const ON = "(?: (?!(?:as|because|since|but|however|although)\\b)\\w+)*";
const SEES =
  "you (?:are |re |can )?(?:see|seeing|read|reading|get|getting|received?) (?:this|the)\\b";
const MAY_COME: readonly RegExp[] = [
  new RegExp(`\\b(?:if|in case|in the event|whether|unless|whenever)\\b(?! ${SEES})${ON}$`),
  new RegExp(`\\bwhen (?:there (?:is|are)|you (?:have|hit|see|run into|experience))${ON}$`),
  new RegExp(`^(?:should|having)\\b${ON}$`),
  new RegExp(`^(?:for|with|about|regarding) (?!there )(?:\\w+ ){0,3}${TROUBLE}${ON}$`),
  new RegExp(`\\b(?:any|no|without) (?:\\w+ (?:(?:or|and) )?)?${TROUBLE}${ON}$`),
  new RegExp(
    `(?:^|^please |^you can |^to |\\b(?:contact|email|write to|call|message) (?:\\w+ ){0,2}to )report(?:ing)? (?:\\w+ ){0,3}${TROUBLE}${ON}$`,
  ),
  new RegExp(
    `(?:^(?:please |you can |you may )?(?:contact|email|write to|call|message|ask)|\\b(?:help|support|assist\\w*|questions?))(?: \\w+){0,3} (?:about|for|with|regarding) (?!there )(?:\\w+ ){0,3}${TROUBLE}${ON}$`,
  ),
];
// "Any questions, concerns, or issues with your application" has commas of its own.
const LISTED = new RegExp(`^(?:(?:or|and|nor) )?(?:\\w+ )?${TROUBLE}${ON}$`);
const MAY_LIST = new RegExp(
  `(?:\\b(?:if|in case|unless|any|no|without|for|with|about|regarding)\\b(?! ${SEES})|^(?:should|having)\\b)${ON}$`,
);
const ONE_OF_A_LIST = /^(?:(?:or|and|nor) .*|\w+(?: \w+)?)$/;

// An error says it alone. A company may also write of the problems it solves.
const TROUBLED_ARABIC =
  /(?<=^| )(?:خطا|اخطاء)(?! (?:مطبعي|املائي))(?= |$)|(?<=(?:^| )(?:حدثت|حصلت|وقعت|ظهرت|واجهنا|واجهتنا|نواجه|تواجهنا|حدث|حصل|وقع|ظهر|هناك|توجد|يوجد|لدينا) (?:\p{L}+ )?)(?:مشكله|مشكلات|مشاكل|خلل)(?= |$)|(?<=^| )(?:مشكله|مشكلات|مشاكل|خلل)(?= (?:في|اثناء|خلال|مع|عند) )/gu;
// What stands before it when it may come: "if" with words that only say it came, "any" and "without",
// and a request to report it. "لو سمحت" is "please".
const MAY_COME_ARABIC: readonly RegExp[] = [
  /(?:(?:^| )(?:اذا|لو|في (?:حال|حاله))|^ان(?= (?:واجه|صادف|كان|كنت|حدث|حصل|وجد)))(?: (?:وقعت?|حصلت?|حدثت?|ظهرت?|يوجد|توجد|كان|كانت|كنت|كنتم|تواجه|تواجهون|وجدت|وجدتم|لاحظت|لاحظتم|رايت|رايتم|هناك|لديك|لديكم|واجهت|واجهتم|واجهتك|واجهتكم|صادفت|صادفتك|اي)){0,4} $/,
  /(?:^| )(?:(?:حال|حاله|عند) (?:وجود|حدوث|وقوع|مواجهه)|ب?دون|لا (?:توجد|يوجد)|[لب]?اي)(?: اي)?(?: \p{L}+ او){0,3} $/u,
  /(?:^| )(?:للابلاغ|ابلغ|ابلغنا|ابلغونا|بلغنا|اخبرنا|اخبرونا) عن(?: اي)? $/,
];

const troubledInArabic = (clause: string): boolean =>
  [...clause.matchAll(TROUBLED_ARABIC)].some(({ index }) => {
    const before = clause.slice(0, index);
    return before === "" || !MAY_COME_ARABIC.some((may) => may.test(before));
  });

/** Whether `clause` tells of trouble that came, where one before it may have begun a condition. */
const troubledInEnglish = (clause: string, lists: boolean): boolean =>
  TROUBLED.some((tells) =>
    [...clause.matchAll(tells)].some(({ index, 0: found }) => {
      const told = clause.slice(0, index + found.length);
      return !MAY_COME.some((may) => may.test(told)) && !(lists && LISTED.test(told));
    }),
  );

/** Whether a sentence with these parts between its commas tells of trouble that came. */
export function troubled(clauses: readonly string[]): boolean {
  let lists = false;
  return clauses.some((clause) => {
    if (troubledInEnglish(clause, lists) || troubledInArabic(clause)) return true;
    lists = (lists && ONE_OF_A_LIST.test(clause)) || MAY_LIST.test(clause);
    return false;
  });
}

const NOW = "(?: (?:(?:\\w+ )?now|at the moment|please|do not)\\b|$)";
const YOURS = `(?:your|the|this) (?:\\w+ )?${SENT}`;
const SENT_ARABIC =
  "(?:طلبك|طلبكم|الطلب|طلب (?:التوظيف|التقديم)|النموذج|نموذجك|سيرتك|ملفك|ملفاتك|الملف|الملفات|بياناتك|اجاباتك)";
// A review of what arrived goes on after the sending, so it is none of these.
const STILL_SENDS: readonly RegExp[] = [
  /\b(?:submission|upload)(?: is)?(?: still| currently)? (?:pending|processing(?! (?:may|can|takes?|usually|normally|times?|will))|queued|in progress)\b(?! (?:\w+ )?(?:review|approval|assessment|evaluation|decision|consideration))/,
  /\b(?:(?:pending|awaiting|queued for) (?:submission|upload)|waiting to be (?:submitted|sent|uploaded))\b/,
  new RegExp(
    `(?<!\\bcopy of (?:your|the|this) (?:\\w+ )?)\\b${SENT} (?:is|are)(?: \\w+)? being (?:(?:submitted|uploaded)\\b|sent(?:${NOW}| to(?: \\w+){1,3} (?:now|please|do not)\\b))`,
  ),
  new RegExp(`\\bwhile we (?:\\w+ )?(?:submit|send|upload)(?:ting|ing)? ${YOURS}\\b`),
  /\bwait while we (?:\w+ )?process(?:ing)? (?:your|the|this) (?:\w+ )?(?:application|submission|form)\b/,
  // A wait for the sending itself. One for a review or a mail comes after it.
  new RegExp(
    `\\bwait (?:until|till|for|while) (?:${YOURS}|it) (?:\\w+ ){1,3}(?:submitted|uploaded|sent(?! to\\b))\\b`,
  ),
  new RegExp(
    `\\bwait (?:until|till|while) we (?:\\w+ ){0,3}(?:submit|send|sent|upload)(?:t?ed|t?ing)? ${YOURS}\\b(?! to\\b)`,
  ),
  new RegExp(`\\bstill (?:submitting|sending|uploading) ${YOURS}\\b`),
  new RegExp(
    `(?:^|\\b(?:we|we are|we re|now|please wait) )(?:submitting|sending|uploading|finali[sz]ing) (?:${YOURS}|application)${NOW}`,
  ),
  /^(?:now )?processing (?:your|the|this) (?:application|submission)(?: now| please wait)?$/,
  /\bdo not (?:\w+ (?:this page )?or )?(?:close|leave|refresh|reload) (?:this|the|your) (?:page|window|tab|browser)\b/,
  /^please wait(?: a moment| a few seconds)?$|^(?:يرجي|الرجاء) الانتظار$/,
  new RegExp(
    `(?:^| )(?:جاري|جار|يجري|يتم)(?: الان| حاليا)? (?:ارسال|تقديم|رفع|تحميل) ${SENT_ARABIC}(?= الان| حاليا| يرجي| الرجاء| رجاء| من فضلك|$)`,
  ),
  /(?:^| )(?:(?:جاري|جار|يجري) (?:ال)?(?:ارسال|تقديم|رفع|تحميل)$|قيد (?:الارسال|التقديم|الرفع)(?: |$))/,
];

/** Whether one of `parts` of a sentence tells that the application is on its way still. */
export const stillSends = (parts: readonly string[]): boolean =>
  parts.some((part) => STILL_SENDS.some((tells) => tells.test(part)));
