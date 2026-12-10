// Layer 1 of the action guard for the fields only the person fills: a government ID, a date of
// birth, bank details or a password (README; ARCHITECTURE §4.4). It reads the words a read shows,
// in English and Arabic, and a field's type and autocomplete, which hold in every language.

import { ARABIC, ARABIC_PATTERNS, ownForm } from "./sensitive-arabic.ts";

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

// English, matched in lower case. A passport or licence counts only by its number, so a question
// whether the person has one stays the agent's, as does an ID an employer or a school gives.
const ENGLISH = [
  /\bpass(?:word|code|phrase)\b/,
  /\b(?:date|day|month|year) of birth\b/,
  /\bbirth ?(?:date|day|month|year)\b/,
  /\bd(?:\.?o\.?b|\.? o\.? b)\b/,
  /\b(?:social security|social insurance|national insurance)\b/,
  /\b(?:ssn|itin|nino|qid|iqama|ppsn|cnic)\b|\bn\.?i\.? (?:number|no\b|#)|\bfin (?:number|no\b|#)|\bcpr (?:number|no\b|#)(?!.{0,200}\b(?:first aid|certif))/,
  /\bs\.?s\.? ?(?:#|no\b|number)|\bs\.?s\.?n\b|\bsoc(?:ial)?\.? sec(?:urity)?\.? (?:no\b|number|#)/,
  /\b(?:sin|tin) (?:number|no\.|#)/,
  /\bwhen were you born\b/,
  /\bnational (?:id(?:entity|entification)?|number)\b/,
  /\bpersonal (?:id|identity|identification)\b/,
  /\b(?:government(?: issued)?|state|civil|emirates) id\b/,
  /\btax(?:payer)? (?:id|identification|file|number|no\.|#)|(?<!\b(?:experience|knowledge|familiarity|expertise|understanding|background|work|worked|working|advis(?:e|ed|ing)|consult(?:ed|ing)?|explain(?:ed|ing)?|taught|teach(?:ing)?)(?: [^ .?]+){0,3} (?:with|of|on|about|in|under) the )\btax code\b|\btaxpayer code\b/,
  /\b(?:identity|identification) (?:card|number|document|no\.|#)/,
  /(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job|vacancy|position|posting|opening) )\bi\.?d\.?(?: document)?(?: (?:card|number|no\.)| ?#)/,
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit)(?: document)? ?(?:number|num\b|nr\b|no\.|#|id\b)/,
  /\biban\b/,
  /\bbank(?:ing)? (?:account|details|information|info|name|code|branch)\b/,
  /\byour bank\b|\b(?:checking|chequing|savings|deposit) account\b/,
  // A social site's account, and a card an employer, a school or a shop gives, have no bank's number.
  /\b(?:(?<!\b(?:twitter|github|gitlab|linkedin|instagram|facebook|social media|email) )account|(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?) )card|routing|transit) ?(?:number|num\b|nr\b|no\.|#)/,
  /\bacct?\.? ?(?:number|num\b|no\b|#)|\baba (?:number|no\b|#|routing)|\brouting aba\b/,
  /\bname of (?:the |your )?bank\b|\b(?:select|choose|pick|enter) (?:the |your |a )?bank\b(?! holidays?\b)/,
  // OTP is also Erlang's library and an on-time rate, so it counts beside a code's words or alone.
  /\bone time (?:code|pin)\b|\b(?:verification|confirmation) code\b|\b(?:enter|sms|e ?mail|text|phone|mobile) (?:the |your |an? )?otp\b|(?<!\b(?:erlang|elixir) )\botp\b(?=[^.?]{0,30}\b(?:code|pin|password|sent|received)\b)/,
  /\bdl ?(?:number|no\b|#)|\bdriv(?:er'?s?|ing) lic\.? ?(?:number|no\b|#)/,
  /\b(?:nric|hkid|aadhaa?r)\b|\b(?:ic|pan|pps) (?:number|no\b|#)|\bpan card\b/,
  /(?<!\bgreen )\b(?:account|card) ?holder\b/,
  /\bname on (?:the |your )?(?:(?:credit|debit) )?card\b/,
  /(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?|business) )\bcard'?s? (?:exp(?:ir|\b)|mm yy|name\b)/,
  /\bcard (?:security|verification)\b/,
  /\bsecurity code\b(?! (?:reviews?|analysis|audits?|scanning)\b)/,
  // A job's title, as "Credit Card Risk Analyst" is, names a credit card before the work, and a
  // payment's words after the work, as "processing details for the fee", name the card again.
  /\b(?:credit|debit|payment) card\b(?! (?:risk|fraud|analysts?|operations|products?|managers?|specialists?|services|processing|industry|sales)\b(?![^.?]{0,200}\b(?:fees?|payments?|charges?|details|number|expir|pin)))/,
  /\bsort code\b/,
  /\b(?:bsb|ifsc)\b/,
  /\b(?:cvv|cvc)2?\b/,
  /\b(?:card|atm|bank) pin\b|\bpin (?:number|no\.)/,
];

// SIN, TIN and Swift are English words too, so they count wherever the page writes them in capitals.
const CAPITALS = /\b(?:SIN|TIN)\b|\bSWIFT(?: ?\/ ?BIC)? (?:[Cc]ode|CODE|[Nn]umber|NUMBER)\b/;

// BIC, a SWIFT code, CVN and CSC name companies and code too, so each counts in a short name or
// beside a bank's or a card's words.
const SHORT_OR_BESIDE = [
  { word: /\bbic\b/, beside: /\b(?:bank|iban|swift)|بنك|مصرف|حساب/ },
  {
    word: /\bswift (?:code|number)\b(?! (?:samples?|snippets?|examples?)\b)/,
    beside:
      /\b(?:bank|branch|iban|bic|wire|transfer|payment|payroll|salary|deposit|account|routing)|بنك|مصرف|حساب|تحويل/,
  },
  { word: /\b(?:cvn|csc)2?\b/, beside: /\b(?:card|security|verification)|بطاقه|امان|تحقق/ },
];
// A short name has three words at most, leaving out what is in brackets and words of asking.
const SHORT_WORDS = 3;
const ASKING = /\b(?:please|enter|type|provide|your|the|a|an)\b/g;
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
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|(?<!\b(?:twitter|github|gitlab|linkedin|instagram|facebook|social media|email) )account|routing|(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?) )card|transit|iban|(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job|vacancy|position|posting|opening) )id|identity|identification|tax|taxpayer|pin(?! no ?[/|,(] ?(?:zip|postal|post ?code))|sin|tin)(?: document)?[ _\-‐‑‒–—]no\b(?! (?:longer|more|later|matter|documents?|available|points)\b)/;
// A/C is an account only with its slash, as "a C# developer" is not one.
const ACCOUNT_SHORT = /\ba ?\/ ?c\b[ _\-‐‑‒–—]?(?:number|num\b|no\b|#)/;

// A short name, as "Number" under "Card" or "التاريخ" under "الميلاد", names the field with its
// group's words, read either way round. A number, as "Number" under "Passport details" or "License
// no" under "Driver's license", is the number of the document its group names.
const NUMBER_NAME =
  /^(?:if (?:yes|so),? )?(?:number|num|no\.|nr\.?|#|id|(?:licen[cs]e|(?:travel )?document|permit|card) (?:number|num|no\.?|nr\.?|#))$|^(?:(?:اذا نعم|ان وجد|ان كان|اذا كان)،? )?(?:ال)?رقم(?: (?:ال)?(?:وثيقه|تصريح|مستند|بطاقه|رخصه))?$/;
const SHORT_NAME =
  /^(?:number|num|no\.|nr\.?|#|id|code|date|day|month|year|holder|name|expiry(?: date)?|expiration(?: date)?|exp\.?(?: date)?|mm yy(?:yy)?|(?:تاريخ )?(?:ال)?انتهاء(?: (?:ال)?صلاحيه)?|(?:تاريخ )?(?:ال)?صلاحيه|رقم|الرقم|تاريخ|التاريخ|يوم|اليوم|شهر|الشهر|سنه|السنه|اسم|الاسم)$/;
const DOCUMENT =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|(?<!\b(?:employee|staff|student|member|badge|library) )(?:id|identity) (?:card|document))\b|جواز|هويه(?! (?:الموظف|الطالب))|رخصه (?:ال)?(?:قياده|سياقه|سواقه|سائق)|^(?:ال)?اقامه$|(?:تصريح|بطاقه|بيانات|معلومات|تفاصيل) (?:ال)?اقامه/;

// A question whether the person holds the thing, as "Do you hold a passport?" or "هل لديك جواز
// سفر؟" is, asks for no number when a choice of yes or no answers it.
const HOLDS_IT =
  /^(?:do|does|did) you (?:currently )?(?:have|hold|own|possess|carry)\b|^have you (?:got|ever had|ever held)\b|^هل (?:لديك|عندك|تملك|تحمل|معك)/;
const ANSWER = /^(?:yes|no)\b|^(?:نعم|لا)(?: |$)/;
// A question whether the person holds the thing that goes on to ask for it, as "if yes, select your
// bank" does.
const REQUEST =
  /\b(?:select|choose|pick|enter|provide|specify|indicate|if yes|if so)\b|(?:^|[ ،,؛])(?:و|ف)?(?:اختر|اختار|حدد|ادخل|اكتب|اذكر|اسم|ان وجد|اذا نعم|ان كان|اذا كان)(?!\p{L})/u;
// A question that goes on after a mark to ask which, as "Do you have a bank account: which bank?" does.
const FOLLOW_ON = /[,;:،؛] (?:and )?(?:which|what)\b/;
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

// A bank alone is the person's bank, "رقم الرخصة" alone is a driving licence's number, with more
// words a licence for work, and OTP alone is a one-time code.
const WHOLE = new Set(["bank", "البنك", "المصرف", "بنك", "مصرف", "رقم الرخصه", "رقم رخصه", "otp"]);

const AUTOCOMPLETE = new Set(["current-password", "new-password", "bday", "one-time-code"]);
const AUTOCOMPLETE_STARTS = ["bday-", "cc-"];

/** A name as the page wrote it, and in plain words. */
interface Words {
  readonly written: string;
  readonly plain: string;
}

// Marks a page may put inside a word, as a soft hyphen or a word joiner, that no reader sees.
const INVISIBLE = /[\u00AD\u200B-\u200F\u061C\u2060\u2066-\u2069\uFEFF]/g;

/**
 * `text` in lower case, with one space between words, one kind of apostrophe, no marks of
 * direction, a hyphen, a slash, a colon or a required mark as a space, and Arabic without its marks
 * and with one form of each letter that pages write in several.
 */
function plainWords(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(INVISIBLE, "")
    .replaceAll(/[-‐‑‒–—_/:*]/g, " ")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(/[ً-ٰٟـ]/g, "")
    .replaceAll(/[أإآٱ]/g, "ا")
    .replaceAll(/[ىی]/g, "ي")
    .replaceAll("ک", "ك")
    .replaceAll("ة", "ه")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** `text` in lower case with one space between words and its marks kept, as "Identity: No" is. */
const markedWords = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(INVISIBLE, "")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(/\s+/g, " ")
    .trim();

const wordsOf = (text: string): Words => ({
  written: text.normalize("NFKC"),
  plain: plainWords(text),
});

/** `first` and `second` read as one name, with a space between them. */
const joined = (first: Words, second: Words): Words => ({
  written: `${first.written} ${second.written}`,
  plain: `${first.plain} ${second.plain}`,
});

/** Whether `autocomplete`, a list of tokens, names a password, a birthday or a card. */
function sensitiveToken(autocomplete: string): boolean {
  return autocomplete
    .toLowerCase()
    .split(/\s+/)
    .some(
      (token) =>
        AUTOCOMPLETE.has(token) || AUTOCOMPLETE_STARTS.some((start) => token.startsWith(start)),
    );
}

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

/** `text` without what closed brackets deeper than `deepest` hold, each bracket read as a space. */
function keptTo(text: string, deepest: number): string {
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

/** How many words `plain` has outside brackets, leaving out words of asking. */
const wordCount = (plain: string): number =>
  outsideBrackets(plain)
    .replaceAll(ASKING, " ")
    .replaceAll(ARABIC_ASKING, " ")
    .split(" ")
    .filter(Boolean).length;

/** `words` without what they hold in brackets. */
const bare = ({ written, plain }: Words): Words => ({
  written: outsideBrackets(written),
  plain: outsideBrackets(plain),
});

/** `plain` without brackets, words of asking and marks, as "Enter your bank:" reads "bank". */
const wholeName = (plain: string): string =>
  outsideBrackets(plain)
    .replaceAll(/[؟?.،,!؛]/g, " ")
    .replaceAll(ASKING, " ")
    .replaceAll(ARABIC_ASKING, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

/** `plain` as it is and in its own form, with Arabic's "your" read as "the". */
const bothForms = (plain: string): string[] => [plain, ownForm(plain)];

/** Whether `plain`, in either form, names the thing in Arabic. */
const namesIt = (plain: string): boolean =>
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
    [OWN_NUMBER, ACCOUNT_SHORT].some((pattern) => pattern.test(marked)) ||
    CAPITALS.test(written) ||
    SHORT_OR_BESIDE.some(({ word, beside }) => word.test(plain) && (short || beside.test(plain))) ||
    namesIt(plain) ||
    (whole && bothForms(plain).some((form) => WHOLE.has(wholeName(form))))
  );
}

// A question ends at its mark, and a sentence at its stop, but not a letter's, as in "U.S.".
const QUESTION_END = /[?؟]|(?<!(?:^|[ .])\p{L})\.(?= |$)/u;

/** What `text` says after its first question or sentence. */
const restAfter = (text: string): string => {
  const end = text.search(QUESTION_END);
  return end < 0 ? "" : text.slice(end + 1).trim();
};

/** Whether `words` ask whether the person holds the thing, and say and ask nothing after it. */
const asksIfHeld = ({ written, plain }: Words): boolean =>
  HOLDS_IT.test(plain) &&
  outsideBrackets(restAfter(plain)) === "" &&
  !REQUEST.test(outsideBrackets(plain)) &&
  !FOLLOW_ON.test(outsideBrackets(markedWords(written))) &&
  !asksForIt({ written: restAfter(written), plain: restAfter(plain) });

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

/** `words` with their brackets' words in line, as "Payment method (Card)" reads "Payment method Card". */
const unwrapped = ({ written }: Words): Words => wordsOf(keptTo(written, 1));

/** `words` without a last word as "details" or a first as "تفاصيل", as "Card details" names the card. */
const lessDetails = ({ written, plain }: Words): Words => ({
  written: written
    .replace(/\s+(?:details|information|info)$/i, "")
    .replace(/^(?:تفاصيل|بيانات|معلومات)\s+/, ""),
  plain: plain
    .replace(/ (?:details|information|info)$/, "")
    .replace(/^(?:تفاصيل|بيانات|معلومات) /, ""),
});

/** Whether `words`, in either form, name a document that has a number, as "Your passport" does. */
const namesDocument = ({ plain }: Words): boolean =>
  bothForms(plain).some((form) => DOCUMENT.test(form));

/** Whether a short name of `own`, read with a group of `groups`, names the field. */
function shortNameAsks(own: readonly Words[], groups: readonly Words[]): boolean {
  // A bracket may hide what names the field, as "(optional)" does, or say it, as "(passport)" does.
  const names = [...own, ...own.map(bare)];
  const around = groups.flatMap((group) => [
    group,
    bare(group),
    lessDetails(bare(group)),
    lessDetails(unwrapped(lessStatus(group))),
  ]);
  return (
    names.some(
      (name) =>
        SHORT_NAME.test(name.plain) &&
        around.some((group) => asksForIt(joined(group, name)) || asksForIt(joined(name, group))),
    ) ||
    names.some((name) => NUMBER_NAME.test(name.plain) && [...around, ...own].some(namesDocument))
  );
}

/** `text` up to the warning it holds, or nothing when the warning starts it. */
function beforeWarning(text: string): Words | undefined {
  // Cut once, in the page's own letters, so the plain words and the written ones end together.
  const flat = text
    .normalize("NFKC")
    .replaceAll(/\p{Mn}/gu, "")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(/[-‐‑‒–—_:*\s]+/g, " ");
  const at = flat.search(WARNING);
  if (at < 0) return wordsOf(text);
  const before = flat.slice(0, at).trim();
  return before === "" ? undefined : wordsOf(before);
}

/** The names `field` gives itself: its own and its placeholder, a text area's up to its warning. */
function ownNames(field: FieldWords): Words[] {
  const name = wordsOf(field.name);
  if (field.placeholder === undefined) return [name];
  const kept =
    field.tag?.toLowerCase() === "textarea"
      ? beforeWarning(field.placeholder)
      : wordsOf(field.placeholder);
  return kept === undefined ? [name] : [name, kept];
}

/**
 * Whether `field` asks for a government ID, a date of birth, bank details or a password: by its
 * type or autocomplete, by its own name or placeholder, by a group's name, or by a short name read
 * with a group's. Else no words join across two names.
 */
export function isSensitive(field: FieldWords): boolean {
  if (field.type?.toLowerCase() === "password") return true;
  if (field.autocomplete !== undefined && sensitiveToken(field.autocomplete)) return true;
  const choice = choosesOnly(field);
  const name = wordsOf(field.name);
  const own = ownNames(field);
  const groups = (field.groups ?? []).map(wordsOf);
  // A choice named by the question answers it, and so does a "Yes" or a "No" in a group the
  // question names, which then names it nothing else.
  const answers = choice && ANSWER.test(name.plain);
  const asking = answers ? groups.filter((words) => !asksIfHeld(words)) : groups;
  const option = OPTION_ROLES.has(field.role ?? "");
  return (
    own.some((words) => !(choice && asksIfHeld(words)) && asksForIt(words, !option)) ||
    asking.some((words) => asksForIt(words)) ||
    shortNameAsks(own, asking)
  );
}
