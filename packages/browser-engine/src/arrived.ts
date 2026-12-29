// Reads one sentence of a page for the outcome of a form the person sent (outcome.ts): whether it
// says plainly that an application arrived, or denies it, in English and Arabic.
import { stillSends, troubled } from "./arrived-trouble.ts";
import { setOf, wordsOf } from "./guard/words.ts";

/** A part of a text as it is written, and whether it asks. */
interface Part {
  readonly raw: string;
  readonly asks: boolean;
}

/** A sentence a page shows. */
export interface Sentence {
  /** Its words in the plain letters `wordsOf` gives, "haven't" written as "have not". */
  readonly words: string;
  /** The words of each part of it that a comma ends. */
  readonly clauses: readonly string[];
  /** Its words that begin with a capital letter or stand in a greeting, which may be a name. */
  readonly names: ReadonlySet<string>;
  /** Whether it asks, so it tells nothing. */
  readonly asks: boolean;
}

const YOURS = "(?:your|the|this) (?:job )?application";
// "التقدم" is applying, and also going forward, so it counts only with a job or an application.
const TO_A_JOB =
  "(?: علي (?:هذه )?الوظيفه| للوظيفه| لوظيفه| لهذه الوظيفه| للعمل| بطلبك| بطلبكم| بطلب(?=$| (?:عمل|وظيفه|توظيف|للعمل|للوظيفه|لوظيفه)))";
const THANKS = "(?:شكرا(?: جزيلا)?(?: لك| لكم)?(?: جزيلا)?|نشكرك|نشكركم)";
const SAYS: readonly RegExp[] = [
  /\bthank(?:s| you)(?: (?:so|very) much)? for (?:applying|your (?:job )?application|(?:submitting|sending|completing) your (?:job )?application)\b/,
  new RegExp(
    `\\b${YOURS} (?:has been|have been|was|is|has)(?: now)?(?: successfully)?(?: been)? (?:submitted|received|sent)\\b`,
  ),
  new RegExp(`\\b(?:received|submitted|sent) ${YOURS}\\b`),
  /\bsuccessfully applied\b/,
  /^(?:job )?application(?: successfully)? (?:submitted|received|sent)(?: successfully)?$/,
  /(?:^| )(?:تم|لقد تم)(?: بنجاح)? (?:استلام|تسلم|ارسال|تقديم) (?:طلبك|طلبكم|طلب التوظيف|طلب التقديم)(?: |$)/,
  /(?:^| )(?:استلمنا|تلقينا|وصلنا|تسلمنا) (?:طلبك|طلبكم|طلب التوظيف|طلب التقديم)(?: |$)/,
  /(?:^| )وصل (?:طلبك|طلبكم) (?:الينا|بنجاح)(?: |$)/,
  /(?:^| )تم (?:التقديم|ارسال الطلب|استلام الطلب|تقديم الطلب)(?: علي (?:هذه )?الوظيفه| للوظيفه| لهذه الوظيفه)? بنجاح(?: |$)/,
  /^(?:لقد )?تم (?:ارسال|استلام|تقديم) الطلب$/,
  /(?:^| )(?:تقدمت|قدمت)(?: بطلبك| طلبك)?(?: علي (?:هذه )?الوظيفه| للوظيفه| لهذه الوظيفه)? بنجاح(?: |$)/,
  new RegExp(`(?:^| )تم التقدم${TO_A_JOB} بنجاح(?: |$)`),
  new RegExp(
    `(?:^| )${THANKS}(?: علي)? (?:لتقدمك|لتقدمكم|تقدمك|تقدمكم|للتقدم|التقدم)${TO_A_JOB}(?: |$)`,
  ),
  new RegExp(
    `(?:^| )${THANKS}(?: علي)? (?:لتقديمك|لتقديمكم|تقديمك|تقديمكم|للتقديم|التقديم|(?:تقديم|لتقديم|ارسال|لارسال) (?:طلبك|طلبكم))(?: |$)`,
  ),
  // "We confirm receipt" may tell of what the site does each time, so only what follows from it may
  // stand after it.
  /^(?:نؤكد|هذا تاكيد|هذه الرساله (?:لتاكيد|تاكيد|تؤكد))(?: لك| لكم)?(?: علي)? (?:استلامنا|استلام|تلقينا|تلقي|وصول) ل?(?:طلبك|طلبكم)(?= وس\p{L}+|$)/u,
];

// The only words that may stand before what a page says, with names. Any other may turn it round.
const PLAIN = setOf(
  "we ve have has you just now also successfully and great good news congratulations congrats success hi hello hey dear many thanks thank it is all done the our team hiring company at for interest in your so well yes ok okay نحن لقد قد وقد مرحبا اهلا بك بكم تهانينا مبروك عزيزي عزيزتي شكرا جزيلا لك لكم نشكرك نشكركم علي لاهتمامك لاهتمامكم اهتمامك اهتمامكم بالعمل معنا بالانضمام الينا بنجاح",
);
const TELLS: readonly RegExp[] = [
  /^(?:this is to |we (?:can |are (?:happy|pleased|glad|delighted) to ))confirm(?: that)? /,
  /^(?:يسرنا|يسعدنا|يطيب لنا|نود|نحب) ان (?=نؤكد |نشكرك |نشكركم )/,
  /^(?:(?:يسرنا|يسعدنا|يطيب لنا|نود|نحب) (?:ان )?)?(?:نؤكد|(?:نعلم|نخبر|نبلغ|اعلام|اخبار|ابلاغ)(?:ك|كم))(?: لك| لكم)? ب?(?:اننا|انه|ان) /,
];
// What is said to someone by name, up to a comma.
const GREETS = setOf("مرحبا اهلا عزيزي عزيزتي");
const MOST_GREETED = 4;
// A name too may be one of these at the start of a sentence. They make it a condition, a denial, an
// order or a word about someone else.
const TURNS = setOf(
  "once after when if until before unless whether not never no nobody none nothing neither nor cannot unable failed someone anyone everyone another already will would could should must may might please yet check confirm ensure verify make see",
);
const NOT_AFTER = setOf(
  "not never nobody none unable failed neither nor without hardly yet ما لم لن لا ليس ليست غير تعذر فشل بدون دون ولم ولن ولا وما وليس وغير",
);
// Right after it, these make it a condition.
const DEPENDS = setOf(
  "when once if after only by before until unless without as عند عندما اذا بعد قبل بمجرد",
);
// After what the page says, these make it a word of another day, another job or a copy. So does
// any number, as in a date.
const ELSEWHERE =
  /\p{N}|\b(?:previously|before|already|another|other|different|back|incorrectly|ago|draft|to your (?:email|inbox))\b|(?:^| )(?:سابقا|مسبقا|من قبل|السابق|القديم|الاول|الاخير|الاخر|ك?مسوده|اخري|اخر|الي بريدك)(?: |$)/u;

// "Sent to you in error" says that a message went to the wrong person, so it denies nothing.
const MISSENT =
  "(?:received|receive|got|get|sent|reached|delivered|this (?:is|was)) (?:(?:this|the|it|that|an?|our|you|to|e ?mail|message|letter|notice|confirmation) ){0,5}in ";
const WRONG = new RegExp(
  `\\b(?:went wrong|try again|(?<!\\b(?:by|spelling|typing|without|without any) |\\b${MISSENT})error|errors|error (?:code|has|have|occurred|while|when|with|in your|processing|submitting|sending|uploading|saving|\\d+)|failed|unsuccessful|(?:not|never|nobody|none)(?: \\w+){0,4} (?:submitted|received|sent)|(?:unable|not (?:been )?able) to (?:submit|send|process|receive|save|complete|accept|find|upload)|please (?:correct|fix|complete))\\b|(?:^| )(?:حدث خطا|حاول مره|حاول مجددا|فشل|تعذر|يرجي تصحيح|يرجي اكمال|(?:لم|ما|لن) (?:يتم|تتم|نستلم|نتلق|يصلنا|تصلنا|يصل|تصل|استلمنا|تلقينا|وصلنا|وصل|يرسل|ترسل|تقدم))(?: |$)`,
);

// A list of the steps of hiring, or of what the person sent another day, names its steps alone.
const STAGE =
  /^(?:withdraw(?: application)?|(?:phone |first |final )?interviews?|(?:job )?offer|assessment|screening|المقابله|عرض العمل)$/;
const LIST =
  /^(?:(?:my|your|all|submitted|active|current|past|previous|recent) (?:job )?applications(?: \p{N}+)?|طلباتي|طلباتك|طلباتكم|(?:جميع )?الطلبات(?: السابقه)?|طلبات التوظيف)$/u;

// The page still asks something of the person, or the job is gone, whatever else it thanks for.
const NOT_OVER =
  /\b(?:not (?:yet )?complete|incomplete|almost (?:done|there|finished)|to (?:finish|complete)|(?:verify|confirm|activate) your|more questions|draft|expired|no longer|closed|enter the code|(?:could|was) not)\b|(?:^| )(?:غير مكتمل|لاكمال|لانهاء|اكمل|(?:تحقق|التحقق) من|(?:تاكيد|اكد) (?:عنوان )?بريدك|مسوده|ادخل الرمز|انتهت|مغلق|لم يعد)(?: |$)/;
const NUMBER = "(?:\\p{N}+|one|two|three|four|five|six|seven|eight|nine|ten)";
const STEP = new RegExp(
  `\\b(?:step|page|part|section|stage) ${NUMBER} (?:(?:out )?of )?${NUMBER}\\b|\\bstep \\p{N}+ of |^(?:step )?${NUMBER} of ${NUMBER}$|^step ${NUMBER}$|(?:^| )(?:ال)?(?:خطوه|صفحه|مرحله) [\\p{L}\\p{N}]+ (?:من|\\p{N}+)(?: |$)|^(?:ال)?خطوه \\p{N}+$|^\\p{N}+ من \\p{N}+$`,
  "u",
);

// A page writes "haven't" with one of many marks, or with none.
const SHORT_NOT =
  /\b(have|has|had|is|was|were|are|do|does|did|could|would|should|must|need)n ?t\b/g;
const FIRST_ASKS = setOf("have has had did do does is was are were can هل");

// Right after a greeting, these too say when or with what, and are no name.
const NO_NAME = setOf("مع فور حال حين لدي لو متي كلما ريثما في من");

/** The words that `raw` greets someone with, as an Arabic name has no capital letter to tell it by. */
function greeted(raw: string): readonly string[] {
  const [head = ""] = raw.split(/[،,]/);
  const words = head === raw ? [] : wordsOf(head);
  const greets = GREETS.has(words[0] ?? "") && words.length <= MOST_GREETED;
  const turns = [DEPENDS, NOT_AFTER, NO_NAME];
  return greets && !words.some((word) => turns.some((of) => of.has(word))) ? words : [];
}

/** The parts of a sentence between its commas, and between dashes with a space on both sides. */
export const partsOf = (raw: string): readonly string[] => raw.split(/[,،、，]|\s[-–—]\s/u);

/** Whether the marks that end a sentence make it a question. */
export const isAsked = (mark: string): boolean => /[?؟？﹖]/.test(mark);

// Swedish opens a quotation with the mark that closes an English one, and Danish with the French one.
// The mark that closes the question itself may stand first.
const OPENS = /^(?:\s*["'”’»›](?=\s))?\s*(?:[“‘„‚«‹「『]|["'”’»›](?=\S))/;
const CLOSES = /["”“»«」』](?!\p{L})|['’‘›‹]$/u;
const CLOSES_ALONE = /^["'”’“‘»›«‹」』＂＇]$/;
const CLOSES_FIRST = /^\s*["'”’“‘»›«‹」』]/;

/** Which of these parts of a text a question beside them quotes. */
export function quotedOf(parts: readonly Part[]): readonly boolean[] {
  let [open, asked] = [false, false];
  return parts.map(({ raw: written, asks }, at) => {
    const raw = written.normalize("NFKC");
    // A line may end in a space, so the question stands before a part with no words.
    if (raw.trim() === "") {
      asked ||= asks;
      return open;
    }
    // After a full stop, the mark that closes a quotation begins the next part.
    const quoted = open ? !CLOSES_FIRST.test(raw) : asked && OPENS.test(raw);
    open = quoted && !CLOSES.test(raw.trimStart().slice(1));
    asked = asks;
    const next = parts[at + 1];
    return quoted || (next?.asks === true && CLOSES_ALONE.test(next.raw));
  });
}

/** The sentences of `text`. A line ends one too, as a heading has no full stop. */
export function sentencesOf(text: string): readonly Sentence[] {
  const parts = [...text.matchAll(/([^\n.!?؟？﹖:;؛]+)([\n.!?؟？﹖:;؛]*)/g)].map(
    ([, raw = "", mark = ""]) => {
      const said = wordsOf(raw.replaceAll("ʼ", "'"));
      return { raw, said, asks: isAsked(mark) || FIRST_ASKS.has(said[0] ?? "") };
    },
  );
  const quoted = quotedOf(parts);
  return parts.flatMap(({ raw, said, asks }, at) => {
    const words = said
      .join(" ")
      .replaceAll(SHORT_NOT, "$1 not")
      .replaceAll(/\bcan ?t\b|\bcannot\b/g, "can not")
      .replaceAll(/\bwon ?t\b/g, "will not");
    if (words === "") return [];
    const capital = (raw.match(/\p{Lu}[\p{L}\p{N}\p{Mn}]*/gu) ?? []).flatMap(wordsOf);
    const names = new Set([...capital, ...greeted(raw)]);
    const clauses = partsOf(raw).map((clause) => wordsOf(clause).join(" "));
    return [{ words, clauses, names, asks: asks || quoted[at] === true }];
  });
}

/** Whether `sentence` says plainly that an application arrived. */
export function saysArrived({ words, names, asks }: Sentence): boolean {
  if (asks) return false;
  const said = TELLS.reduce((left, tells) => left.replace(tells, ""), words);
  return SAYS.some((says) => {
    const found = says.exec(said);
    if (found === null) return false;
    const before = said.slice(0, found.index).split(" ").filter(Boolean);
    const rest = said.slice(found.index + found[0].length).trim();
    const after = rest.split(" ");
    const plain = before.every((word) => !TURNS.has(word) && (PLAIN.has(word) || names.has(word)));
    const turned = DEPENDS.has(after[0] ?? "") || after.some((word) => NOT_AFTER.has(word));
    return plain && !turned && !ELSEWHERE.test(rest);
  });
}

/** What a question tells before its last comma, or nothing where it asks from its first word. */
const toldBefore = (clauses: readonly string[]): readonly string[] =>
  FIRST_ASKS.has(clauses[0]?.split(" ")[0] ?? "") ? [] : clauses.slice(0, -1);

/** Whether `sentence` says that nothing arrived, that the form goes on, or lists other forms. */
export const deniesIt = ({ words, clauses, asks }: Sentence): boolean =>
  [WRONG, STAGE, LIST, NOT_OVER, STEP].some((denies) => denies.test(words)) ||
  stillSends([words, ...clauses]) ||
  troubled(asks ? toldBefore(clauses) : clauses);
