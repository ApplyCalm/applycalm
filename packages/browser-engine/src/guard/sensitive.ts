// Layer 1 of the action guard for the fields only the person fills: a government ID, a date of
// birth, bank details or a password (README; ARCHITECTURE §4.4). It reads the words a read shows,
// in English and Arabic here and in every language that has a table in private-words.ts, and a
// field's type and autocomplete, which hold in every language.

import { lessEmptyBrackets } from "./brackets.ts";
import { asksByKind } from "./field-kind.ts";
import { asksANumber } from "./fill-words.ts";
import { lessOthers } from "./other-meanings.ts";
import { asksInTables, holdsADocument, isBrief, saysANumber } from "./private-words.ts";
import { waysOf, waysOfField } from "./readings.ts";
import { ARABIC, ARABIC_PATTERNS, ownForms } from "./sensitive-arabic.ts";
import { CAPITALS, CARD_NAME, ENGLISH, SHORT_OR_BESIDE } from "./sensitive-english.ts";
import { lessClitics, partsOf, POSSESSIVE } from "./sensitive-glued.ts";

/** What the guard reads of a field to tell whether it is the person's to fill. */
export interface FieldWords {
  /** The accessible name the read shows. */
  readonly name: string;
  /** The role the read shows, which tells a choice from a field the agent types into. */
  readonly role?: string;
  /** The tag, which tells a list from a field that takes typing when both read as a combobox. */
  readonly tag?: string;
  /** The names of the groups the read shows around the field, outermost first. */
  readonly groups?: readonly string[];
  /** The `placeholder` attribute, which some forms name a field by. */
  readonly placeholder?: string;
  /** The `type` attribute, when the field has one. */
  readonly type?: string;
  /** The `autocomplete` attribute, when the field has one. */
  readonly autocomplete?: string;
}

// A short name has three words at most, leaving out what is in brackets and words of asking.
const SHORT_WORDS = 3;
const ASKING = /\b(?:please|enter|type|provide|your|my|the|a|an)\b/g;
const ARABIC_ASKING = /(?:^| )(?:يرجي|الرجاء|ادخل|ادخال|اكتب|الخاص|بك)(?= |$)/g;
// A text area's placeholder names its field only up to what it tells the person not to give, as a
// cover letter's may warn. A field of one line reads its placeholder whole, as "Passport number,
// don't include spaces" names its field.
const WARNING =
  /\b(?:do not|don't|dont|never|avoid|no need to)\b|(?:^|[ (])(?:لا ت|(?:بدون|دون) ذكر)/i;

// "No" right after a name asks for its number, as "ID No / Passport" does, but after a mark it
// answers, as in "Gender identity: No response", and so it does in "no longer". India's postal PIN
// is no secret. Read with the page's marks kept.
const OWN_NUMBER =
  /\b(?:passport|driv(?:er'?s?|ing)[ _\-‐‑‒–—]licen[cs]e|residence[ _\-‐‑‒–—]permit|(?<!\b(?:twitter|github|gitlab|linkedin|instagram|facebook|social media|email)[ _\-‐‑‒–—])account|routing|(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?)[ _\-‐‑‒–—])card|transit|iban|(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job|vacancy|position|posting|opening)[ _\-‐‑‒–—])i\.?d\.?|identity|identification|tax|taxpayer|pin(?! no ?[/|,(] ?(?:zip|postal|post ?code))|sin|tin|travel[ _\-‐‑‒–—]document)(?:[ _\-‐‑‒–—]document)?[ _\-‐‑‒–—]no(?![a-z])(?! (?:longer|more|later|matter|documents?|available|points)\b)/;
// A/C is an account only with its slash, as "a C# developer" is not one.
const ACCOUNT_SHORT =
  /\ba ?\/ ?c(?![a-z0-9])[ _\-‐‑‒–—:/.]*(?:number|num\b|no\b|#|holder)|\bbank a ?\/ ?c(?![a-z0-9])/;

// A short name, as "Number" under "Card" or "التاريخ" under "الميلاد", names the field with its
// group's words, read either way round. A number, as "Number" under "Passport details" or "License
// no" under "Driver's license", is the number of the document its group names.
const NUMBER_NAME =
  /^(?:if (?:yes|so),? )?(?:number|num|no\.|nr\.?|#|id|(?:licen[cs]e|(?:travel )?document|permit|card) (?:number|num|no\.?|nr\.?|#))$|^(?:(?:اذا نعم|ان وجد|ان كان|اذا كان)[،,]? ?)?(?:ال)?رقم(?: (?:ال)?(?:وثيقه|تصريح|مستند|بطاقه|رخصه))?$/;
const SHORT_NAME =
  /^(?:number|num|no\.|nr\.?|#|id|code|date|day|month|year|holder|name|routing|account|answer|branch(?: (?:code|number))?|dd|mm|yy(?:yy)?|expiry(?: date)?|expiration(?: date)?|exp\.?(?: date)?|valid (?:thru|through|until)|mm yy(?:yy)?|(?:تاريخ )?(?:ال)?انتهاء(?: (?:ال)?صلاحيه)?|(?:تاريخ )?(?:ال)?صلاحيه|رقم|الرقم|تاريخ|التاريخ|يوم|اليوم|شهر|الشهر|سنه|السنه|اسم|الاسم|اجابه|الاجابه)$/;
const DOCUMENT =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|travel document|(?<!\b(?:employee|staff|student|member|badge|library) )(?:(?:id|identity) (?:card|document)|photo id)|identification document|proof of (?:your )?(?:id|identity|identification)|document (?:proving|confirming|certifying|verifying) (?:your |the )?identity)\b|جواز|هويه(?! (?:الموظف|الطالب))|رخصه (?:ال)?(?:قياده|سياقه|سواقه|سائق)|^(?:ال)?اقامه$|(?:تصريح|بطاقه|بيانات|معلومات|تفاصيل) (?:ال)?اقامه/;

// A question whether the person holds the thing, as "Do you hold a passport?" or "هل لديك جواز
// سفر؟" is, asks for no number when a choice of yes or no answers it.
const HOLDS_IT =
  /^(?:do|does|did) you (?:currently )?(?:have|hold|own|possess|carry)\b|^have you (?:got|ever had|ever held)\b|^هل (?:لديك|عندك|تملك|تحمل|معك)/;
const ANSWER = /^(?:yes|no)\b|^(?:نعم|لا)(?: |$)/;
// A question whether the person holds the thing that goes on to ask for it, as "if yes, select your
// bank" does.
const REQUEST =
  /\b(?:select|choose|pick|enter|provide|specify|indicate|if yes|if so)\b|\((?:and )?(?:which|what)\b|(?:^|[ ،,؛(])(?:و|ف)?(?:اختر|اختار|حدد|ادخل|اكتب|اذكر|اسم (?:ال)?(?:(?:بنك|مصرف)(?:ي|ك|كم|كن)?|(?:صاحب|حامل)(?:ه|ها|هم)?|فرع|بطاقه|حساب)|ان وجد|اذا نعم|ان كان|اذا كان)(?!\p{L})/u;
// A question that goes on after a mark to ask which, as "Do you have a bank account: which bank?" does,
// and a bracket that only tells how to answer, as "(select one)" does.
const FOLLOW_ON =
  /(?:[,;:،؛] ?|\s[-‐‑‒–—] |\band )(?:and )?(?:which|what)\b|(?:[,;:،؛]|\s[-‐‑‒–—]) ?(?:و|ف)?(?:ما|ماذا|اي|أي|أى)(?!\p{L})/u;
const HOW_TO_ANSWER =
  /\((?:please )?(?:select|choose|pick|tick|check)(?: one| an? option)?\)|\((?:اختر|اختار|حدد)\)/g;
const TEXT_ROLES = new Set(["textbox", "searchbox", "spinbutton"]);
// A radio's or a checkbox's name is an answer, as "Bank" is under "Which sector do you work in?".
const OPTION_ROLES = new Set([
  "radio",
  "checkbox",
  "option",
  "switch",
  "menuitemradio",
  "menuitemcheckbox",
]);

// A bank alone is the person's bank, and "رقم الرخصة" alone is a driving licence's number, with
// more words a licence for work.
const WHOLE = new Set(["bank", "البنك", "المصرف", "بنك", "مصرف", "بنكي", "رقم الرخصه", "رقم رخصه"]);

/** A name as the page wrote it, and in plain words. */
interface Words {
  readonly written: string;
  readonly plain: string;
}

// Marks a page may put inside a word, as a soft hyphen or a word joiner, that no reader sees, and
// U+034F, which joins nothing.
const INVISIBLE =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|\u034F/g;
// A pile of combining marks takes NFKC a time that grows with its square, and a letter carries no
// more than a few, so a pile reads as its first four and the hamza or madda that would join its
// letter. The two characters NFKC turns wholly into combining marks count as marks.
const MARK_PILE = /([\p{M}\uFF9E\uFF9F]{4})([\p{M}\uFF9E\uFF9F]+)/gu;

/** A pile's first four marks and one of each hamza or madda after them, as "ي" needs to read "ئ". */
const fewMarks = (_pile: string, first: string, rest: string): string =>
  first + [...new Set(rest.match(/[\u0653-\u0655]/gu))].join("");

// A mark after an invisible character would join the letter before it once that character goes,
// as "r" and U+0301 make "ŕ", so it goes with it, but a hamza or madda joins, as "ي" reads "ئ".
const UNSEEN_MARKS =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF](?:(?![\u0653-\u0655])\p{M})*/gu;

/** `text` with no invisible mark, no pile of combining marks, one form of each letter, and "\u2116" as "No.". */
const readable = (text: string): string =>
  text
    .replaceAll(UNSEEN_MARKS, "")
    .replaceAll(MARK_PILE, fewMarks)
    .replaceAll("\u2116", "No.")
    .normalize("NFKC");

/**
 * `text` in lower case, with one space between words, one kind of apostrophe, no possessive, no marks of
 * direction, a hyphen, a slash, a colon or a required mark as a space, and Arabic without its marks
 * and with one form of each letter that pages write in several.
 */
function plainWords(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(INVISIBLE, "")
    .replaceAll(/[-‐‑‒–—_/:*✱]/g, " ")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(POSSESSIVE, "")
    .replaceAll(/[ً-ٰٟـ]/g, "")
    .replaceAll(/[أإآٱ]/g, "ا")
    .replaceAll(/[ىی]/g, "ي")
    .replaceAll("ک", "ك")
    .replaceAll("ة", "ه")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** Whether `name` names such a field only as a whole name, as "Bank" does. */
export const wholeOnly = (name: string): boolean => WHOLE.has(plainWords(name));

/** `text` in lower case with one space between words and its marks kept, as "Identity: No" is. */
const markedWords = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(INVISIBLE, "")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(POSSESSIVE, "")
    .replaceAll(/[ً-ٰٟـ]/g, "")
    .replaceAll(/\s+/g, " ")
    .trim();

const wordsOf = (text: string): Words => {
  const written = lessEmptyBrackets(readable(text));
  return { written, plain: plainWords(written) };
};

/** `first` and `second` read as one name, with a space between them. */
const joined = (first: Words, second: Words): Words => ({
  written: `${first.written} ${second.written}`,
  plain: `${first.plain} ${second.plain}`,
});

/** Where the brackets of `chars` that close stand, so a bracket left open is no bracket. */
function closedBrackets(chars: readonly string[]): ReadonlySet<number> {
  const open: number[] = [];
  const closed = new Set<number>();
  for (const [at, char] of chars.entries()) {
    if (char === "(") open.push(at);
    const start = char === ")" ? open.pop() : undefined;
    if (start !== undefined) {
      closed.add(start);
      closed.add(at);
    }
  }
  return closed;
}

/** How many brackets `text` leaves open. */
function openCount(text: string): number {
  let open = 0;
  for (const char of text) {
    if (char === "(") open += 1;
    else if (char === ")" && open > 0) open -= 1;
  }
  return open;
}

/** `text` with each bracket it leaves open closed at its end, as a name reads it. */
const closedAtEnd = (text: string): string => text + ")".repeat(openCount(text));

/** `text` without what closed brackets deeper than `deepest` hold, each bracket read as a space. */
function keptTo(text: string, deepest: number): string {
  if (!/[()]/.test(text)) return text.replaceAll(/\s+/g, " ").trim();
  const chars = Array.from(text);
  const closed = closedBrackets(chars);
  let depth = 0;
  let kept = "";
  for (const [at, char] of chars.entries()) {
    if (char === "(" || char === ")") {
      if (closed.has(at)) depth += char === "(" ? 1 : -1;
      kept += " ";
    } else if (depth <= deepest) kept += char;
  }
  return kept.replaceAll(/\s+/g, " ").trim();
}

/** `plain` without what it holds in brackets. */
const outsideBrackets = (plain: string): string => keptTo(plain, 0);

/** `plain` as a name, without what it holds in brackets, one left open running to its end. */
const outsideNamed = (plain: string): string => outsideBrackets(closedAtEnd(plain));

/** How many words `plain` has outside brackets as a name, leaving out words of asking. */
const wordCount = (plain: string): number =>
  outsideNamed(plain)
    .replaceAll(ASKING, " ")
    .replaceAll(ARABIC_ASKING, " ")
    .split(" ")
    .filter(Boolean).length;

/** `text` without what it holds in brackets, or with it when that is all, as "(Number" reads "Number". */
function namedPart(text: string): string {
  const outside = outsideNamed(text);
  return outside === "" ? text.replaceAll(/[()]/g, " ").replaceAll(/\s+/g, " ").trim() : outside;
}

/** Whether `plain` leaves a bracket open. */
const leavesOpen = (plain: string): boolean => openCount(plain) > 0;

/** `words` with a bracket left open read as no bracket, as "Licence (no." reads "Licence no.". */
const openAsNone = ({ written, plain }: Words): Words => ({
  written: outsideBrackets(written),
  plain: outsideBrackets(plain),
});

/** `words` without what they hold in brackets, unless that is all of them. */
const bare = ({ written, plain }: Words): Words => ({
  written: namedPart(written),
  plain: namedPart(plain),
});

/**
 * `plain` without brackets, words of asking and marks, as "Enter your bank:" reads "bank". A bracket
 * left open reads as the name's end and as no bracket, as "Bank (select one" and "Your (Bank" show.
 */
function wholeNames(plain: string): string[] {
  const named = [namedPart(plain)];
  if (leavesOpen(plain)) named.push(outsideBrackets(plain));
  return named.map((name) =>
    name
      .replaceAll(/[؟?.،,!؛]/g, " ")
      .replaceAll(ASKING, " ")
      .replaceAll(ARABIC_ASKING, " ")
      .replaceAll(/\s+/g, " ")
      .trim(),
  );
}

const HAS_ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/** `plain` as it is and in its own forms, with Arabic's "your" read as "the". */
const bothForms = (plain: string): string[] =>
  HAS_ARABIC.test(plain) ? [plain, ...ownForms(plain)] : [plain];

/** Whether `plain`, in any form, names the thing in Arabic. */
const namesIt = (plain: string): boolean =>
  HAS_ARABIC.test(plain) &&
  bothForms(plain).some(
    (form) =>
      ARABIC.some((phrase) => form.includes(phrase)) ||
      ARABIC_PATTERNS.some((pattern) => pattern.test(form)),
  );

/**
 * Whether `words` name a government ID, a date of birth, bank details or a password. A `whole`
 * name counts only when it may name the field, and not when it is an answer.
 */
function asksForIt({ written, plain }: Words, whole = true): boolean {
  const short = wordCount(plain) <= SHORT_WORDS;
  const marked = markedWords(written);
  return (
    ENGLISH.some((pattern) => pattern.test(plain)) ||
    [OWN_NUMBER, ACCOUNT_SHORT, CARD_NAME].some((pattern) => pattern.test(marked)) ||
    CAPITALS.test(written) ||
    SHORT_OR_BESIDE.some(({ word, beside }) => word.test(plain) && (short || beside.test(plain))) ||
    namesIt(plain) ||
    (whole &&
      [...new Set([...bothForms(plain), lessClitics(plain)])].some((form) =>
        wholeNames(form).some((named) => WHOLE.has(named)),
      ))
  );
}

// A question ends at its mark, and a sentence at its stop, but not a letter's, as in "U.S.".
const QUESTION_END = /[?؟:]|(?<!(?:^|[ .])\p{L})\.(?= |$)/u;

/** What `text` says after its first question or sentence. */
const restAfter = (text: string): string => {
  const end = text.search(QUESTION_END);
  return end < 0 ? "" : text.slice(end + 1).trim();
};

/** Whether `words` ask whether the person holds the thing, and say and ask nothing after it. */
function asksIfHeld({ written, plain }: Words): boolean {
  const marked = markedWords(written);
  const rest = wordsOf(restAfter(marked));
  return (
    HOLDS_IT.test(plain) &&
    outsideBrackets(rest.plain) === "" &&
    !bothForms(plain.replaceAll(HOW_TO_ANSWER, " ")).some((form) => REQUEST.test(form)) &&
    !FOLLOW_ON.test(outsideBrackets(marked)) &&
    !asksForIt(rest)
  );
}

/** Whether the agent only chooses in `field`: a combobox takes typing unless it is a select. */
function choosesOnly({ role, tag }: FieldWords): boolean {
  if (role === undefined || TEXT_ROLES.has(role)) return false;
  return role !== "combobox" || tag?.toLowerCase() === "select";
}

// A bracket that says only whether a field must be filled, as "(required)" does, names nothing.
const STATUS =
  /\((?:required|optional|mandatory|if applicable|if any|مطلوب|اختياري|إلزامي|الزامي)\)/gi;

/** `words` without a bracket that says only whether the field must be filled. */
const lessStatus = ({ written }: Words): Words => wordsOf(written.replaceAll(STATUS, " "));

/**
 * `words` with their brackets' words in line, as "Payment method (Card)" reads "Payment method
 * Card", each bracket left open read both as closed at the end and as none.
 */
const unwrapped = ({ written }: Words): Words[] =>
  [...new Set([keptTo(closedAtEnd(written), 1), keptTo(written, 1)])].map(wordsOf);

/** `words` without a last word as "details" or a first as "تفاصيل", as "Card/details" names the card. */
const lessDetails = ({ written, plain }: Words): Words => ({
  written: written
    .replace(
      /(?:^|(?<=[\p{L}\p{N}()]))[^\p{L}\p{N}()]+(?:details|information|info)[^\p{L}\p{N}()]*$/iu,
      "",
    )
    .replace(/^(?:تفاصيل|بيانات|معلومات)[^\p{L}\p{N}()]+/u, ""),
  plain: plain
    .replace(/ (?:details|information|info)$/, "")
    .replace(/^(?:تفاصيل|بيانات|معلومات) /, ""),
});

// A bracket names the field with the word before it, as "method (Card)" does, but a library's
// card, as "membership (Card)", is none. Arabic puts the name first, so its bracket reads alone.
function bracketed({ written }: Words): Words[] {
  const found: Words[] = [];
  let [last, before] = ["", ""];
  let inside: string[] | undefined;
  for (const token of written.match(/[^\s()]+|[()]/g) ?? []) {
    if (token === "(") [before, inside] = [last, []];
    else if (token !== ")") {
      last = token;
      inside?.push(token);
    } else if (inside !== undefined && inside.length > 0) {
      const words = inside.join(" ");
      found.push(wordsOf(/\p{Script=Arabic}/u.test(words) ? words : `${before} ${words}`));
      inside = undefined;
    }
  }
  return found;
}

// A count, as "Number of countries", and a phone's number, as "رقم الجوال", are another thing's
// number, but a count of a number's own digits, as "عدد خاناته 9" or "العدد: 9", is none.
const OTHER_NUMBER =
  /\bnumber of\b(?! (?:your|the|this|my|digits|characters|letters)\b)|\bhow many\b|(?<!\p{L})(?:[بو]?ال|[بو])?عدد(?!\p{L})(?! (?:(?:[\d٠-٩۰-۹]+|\p{L}+) ){0,6}(?:[بل]?ال|لل|[بل])?(?:خانات|خانه|ارقام|رقم|احرف|حروف|حرف|رموز|محارف)(?:ه|ها|هم|ك|كم|ا)?(?!\p{L}))(?! (?:[\d٠-٩۰-۹]|(?:واحد|اثن|ثلاث|اربع|خمس|ست(?:ه|ين|ون|م)|سبع|ثمان|تسع|عشر)|الرتبي(?!\p{L})))|\b(?:phone|mobile|cell|telephone|contact) (?:number|no\b|#)|رقم (?:ال)?(?:جوال|هاتف|موبايل|محمول|تليفون|تواصل|اتصال)/u;

// A run of marks in a short name, as "Number-----" has, reads as its first mark, so a page cannot
// make the name long for each of a group's many readings.
const MARK_RUN = /(?:[^\p{L}\p{N}()]|\u0640)+/gu;

/** `run` as its first mark, with a space before and after it where the run has one. */
function firstMark(run: string): string {
  const marks = Array.from(run.replaceAll(/[\s\u0640]/gu, ""));
  const [mark] = marks;
  if (mark === undefined) return /\s/u.test(run) ? " " : "";
  // "#" names a number, as in "A/C - #", so it stays after the first mark.
  const number = mark !== "#" && marks.includes("#") ? "#" : "";
  return `${/^\s/u.test(run) ? " " : ""}${mark}${number}${/\s$/u.test(run) ? " " : ""}`;
}

/**
 * `words` with each run of marks read as one, its plain words kept, as "If yes, #" keeps "if yes,
 * #", and made again, as "No..." reads "No.".
 */
function lessRuns(words: Words): Words[] {
  const less = words.written.replaceAll(MARK_RUN, firstMark);
  return less === words.written ? [words] : [{ written: less, plain: words.plain }, wordsOf(less)];
}

/** Whether `words` name no count and no other thing's number, as "Passport - 9-digit number" does. */
const namesNoOtherNumber = ({ plain }: Words): boolean => !OTHER_NUMBER.test(plain);

/** Whether `words`, in either form, name a document that has a number, as "Your passport" does. */
const namesDocument = ({ plain }: Words): boolean =>
  bothForms(plain).some((form) => DOCUMENT.test(form));

/**
 * The forms of `own` read as a short name: as written, unbracketed, with a bracket left open read
 * as none, without a list's number, in the parts a slash makes, and without Arabic's clitics.
 */
function shortForms(own: readonly Words[]): Words[] {
  // A bracket may hide what names the field, as "(optional)" does, or say it, as "(passport)" does,
  // and one left open may stand before it, as in "Licence (no.".
  const open = own.filter(({ plain }) => leavesOpen(plain)).map(openAsNone);
  const parts = own.flatMap(({ written }) => partsOf(written).map(wordsOf));
  const unclitic = own.flatMap(({ plain }) =>
    lessClitics(plain) === plain ? [] : [wordsOf(lessClitics(plain))],
  );
  const forms = [...own, ...own.map(bare), ...open, ...parts, ...unclitic].flatMap(lessRuns);
  // Each form once, as a slash may part a name into thousands of the same.
  return [
    ...new Map(
      forms.map((words) => [JSON.stringify([words.written, words.plain]), words]),
    ).values(),
  ];
}

/** The forms of `group` a short name is read with: as written, unbracketed, unwrapped and without a last word such as "details". */
const groupForms = (group: Words): Words[] => [
  group,
  bare(group),
  lessDetails(bare(group)),
  ...unwrapped(lessStatus(group)).map(lessDetails),
  ...(leavesOpen(group.plain) ? [openAsNone(group), lessDetails(openAsNone(group))] : []),
  ...bracketed(group).flatMap((words) => [words, lessDetails(words)]),
];

/**
 * Whether a short name of `own`, read with a group of `groups`, names the field. A number's name
 * counts beside a name of its own that names a document and no number, as "Passport" does beside
 * the placeholder "Number", but not "Number of countries your passport lets you visit".
 */
function shortNameAsks(own: readonly Words[], groups: readonly Words[]): boolean {
  const names = shortForms(own);
  const around = groups.flatMap(groupForms);
  return (
    names.some(
      (name) =>
        SHORT_NAME.test(name.plain) &&
        around.some((group) => asksForIt(joined(group, name)) || asksForIt(joined(name, group))),
    ) ||
    // Whether a document is named is read once, as a slash may part a name into thousands.
    (names.some(({ written, plain }) => NUMBER_NAME.test(plain) || asksANumber(written)) &&
      [...around, ...own.filter(namesNoOtherNumber), ...own.flatMap(bracketed)].some(namesDocument))
  );
}

/** `text` up to the warning it holds, or nothing when the warning starts it. */
function beforeWarning(text: string): Words | undefined {
  // Cut once, in the page's own letters, so the plain words and the written ones end together.
  const flat = readable(text)
    .replaceAll(/\p{Mn}/gu, "")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(/[-‐‑‒–—_:*\s]+/g, " ");
  const at = flat.search(WARNING);
  if (at < 0) return wordsOf(text);
  const before = flat.slice(0, at).trim();
  return before === "" ? undefined : wordsOf(before);
}

/** The names `field` gives itself: its own and its placeholder, a text area's up to its warning. */
function ownNames(field: FieldWords, name: Words): Words[] {
  if (field.placeholder === undefined) return [name];
  const kept =
    field.tag?.toLowerCase() === "textarea"
      ? beforeWarning(field.placeholder)
      : wordsOf(field.placeholder);
  return kept === undefined ? [name] : [name, kept];
}

// A mark after an invisible character, and a pile of marks, read two ways, since NFKC and pages
// differ on them: the mark joins the letter before it, or stands apart from it.
export const ODD_MARKS =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF][\p{M}\uFF9E\uFF9F]|[\p{M}\uFF9E\uFF9F]{5}/u;
// A run of invisible characters reads as one before the marks after it are found, so a long run
// with no mark after it is passed once.
const UNSEEN_RUN =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]+/gu;
const BEFORE_MARK =
  /(\p{sc=Latin}[\p{M}\uFF9E\uFF9F]*)?[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF](?=[\p{M}\uFF9E\uFF9F])/gu;

/**
 * `text` with each pile of marks cut to four, and the marks after a run of invisible characters
 * kept from the letter before it: by a space after a Latin letter, as they part two words, else
 * by U+034F, which joins nothing and drops with the invisible characters, so a word stays whole.
 */
const marksApart = (text: string): string =>
  text
    .replaceAll(MARK_PILE, "$1")
    .replaceAll(UNSEEN_RUN, "\u200B")
    .replaceAll(BEFORE_MARK, (_: string, latin: string | undefined) =>
      latin === undefined ? "\u034F" : `${latin} `,
    );

/** The forms of `name` read as a short name, both ways where it holds an odd mark (`isSensitive`). */
const shortNamesOf = (name: string): Words[] =>
  shortForms((ODD_MARKS.test(name) ? [name, marksApart(name)] : [name]).map(wordsOf));

/**
 * Whether the guard reads `name` as a short name, which names such a field only with a group's
 * words, as "Number" does under "Card".
 */
export const isShortName = (name: string): boolean =>
  waysOf(name).some(
    (way) => numbers(way) || shortNamesOf(way).some(({ plain }) => SHORT_NAME.test(plain)),
  );

const numbers = (name: string): boolean =>
  saysANumber(name) || shortNamesOf(name).some(({ plain }) => NUMBER_NAME.test(plain));
/** The same in any words that only tell to fill it in, as "Enter the number" does. */
const asksItsNumber = (name: string): boolean => numbers(name) || asksANumber(name);
const documents = (group: string): boolean =>
  holdsADocument(group) || groupForms(wordsOf(group)).some(namesDocument);

/**
 * Whether the guard reads `name` as a number's name, as "No." or "رقم", which names such a field
 * under a group that names a document, whatever language each is in (`shortNameAsks`).
 */
export const isNumberName = (name: string): boolean => waysOf(name).some(numbers);

/** Whether the guard reads `group`, as a group's name, as naming a document that has a number, as "Passport". */
export const namesADocument = (group: string): boolean => waysOf(group).some(documents);

/**
 * Whether `field` asks for a government ID, a date of birth, bank details or a password: by its
 * type or autocomplete, or by its words, read each way they may read (readings.ts), and both ways
 * where they hold a mark after an invisible character or a pile of marks.
 */
export const isSensitive = (field: FieldWords): boolean => waysOfField(field).some(asksForOne);

function asksForOne(field: FieldWords): boolean {
  if (asksByKind(field) || asksByWords(field) || asksInALanguage(field)) return true;
  const { name, placeholder, groups = [] } = field;
  if (![name, placeholder ?? "", ...groups].some((text) => ODD_MARKS.test(text))) return false;
  return asksByWords({
    ...field,
    name: marksApart(name),
    ...(placeholder === undefined ? {} : { placeholder: marksApart(placeholder) }),
    groups: groups.map(marksApart),
  });
}

/**
 * Whether the words of `field` ask for one in a language that has a table: its own, a group's, or a
 * number's name beside a document's, whichever language each is in.
 */
function asksInALanguage({ name, placeholder = "", groups = [], ...field }: FieldWords): boolean {
  const names = field.tag?.toLowerCase() === "textarea" && !isBrief(placeholder);
  // An empty one asks for nothing, and most fields have no placeholder.
  const own = (names ? [name] : [name, placeholder]).filter((text) => text !== "");
  const option = OPTION_ROLES.has(field.role ?? "");
  const all = [...own, ...groups];
  // No English word holds an odd mark, and a pile of them takes long to read.
  const odd = all.some((text) => ODD_MARKS.test(text));
  const asks = (text: string, answers: boolean): boolean => {
    const words = all.filter((other) => other !== text);
    const said = odd ? text : lessOthers(text, { option: answers, words });
    return asksInTables(said, !answers);
  };
  return (
    own.some((text) => asks(text, option)) ||
    groups.some((text) => asks(text, false)) ||
    // A choice named "No." is an answer.
    (!option && own.some(saysANumber) && all.some(documents)) ||
    (!option && all.some(holdsADocument) && own.some(asksItsNumber))
  );
}

/**
 * Whether the words of `field` ask for one: its own name or placeholder, a group's name, or a
 * short name read with a group's. Else no words join across two names.
 */
function asksByWords(field: FieldWords): boolean {
  const choice = choosesOnly(field);
  const name = wordsOf(field.name);
  const own = ownNames(field, name);
  const groups = (field.groups ?? []).map(wordsOf);
  // A choice named by the question answers it, and so does a "Yes" or a "No" in a group the
  // question names, which then names it nothing else.
  const answers = choice && ANSWER.test(name.plain);
  const asking = answers ? groups.filter((words) => !asksIfHeld(words)) : groups;
  const option = OPTION_ROLES.has(field.role ?? "");
  return (
    own.some((words) => !(choice && asksIfHeld(words)) && asksForIt(words, !option)) ||
    asking.some((words) => asksForIt(words)) ||
    ((asking.length > 0 ||
      own.some((words) => namesDocument(words) || words.written.includes("("))) &&
      shortNameAsks(own, asking))
  );
}
