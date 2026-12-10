// Layer 1 of the action guard for the fields only the person fills: a government ID, a date of
// birth, bank details or a password (README; ARCHITECTURE §4.4). It reads the words a read shows,
// in English and Arabic, and a field's type and autocomplete, which hold in every language.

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
  /\b(?:ssn|itin|nino|qid|iqama|ppsn|cnic)\b|\bni (?:number|no\b|#)|\b(?:fin|cpr) (?:number|no\b|#)/,
  /\bss ?(?:#|no\b|number)|\bs\.?s\.?n\b|\bsoc(?:ial)? sec(?:urity)? (?:no\b|number|#)/,
  /\b(?:sin|tin) (?:number|no\.|#)/,
  // A dotless "no" after the name asks for the number, as "ID No / Passport" does, but not "no longer".
  /\b(?:(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job) )id|identity|identification|tax|taxpayer|pin|sin|tin) no\b(?! (?:longer|more|later|matter)\b)/,
  /\bwhen were you born\b/,
  /\bnational (?:id(?:entity|entification)?|number)\b/,
  /\bpersonal (?:id|identity|identification)\b/,
  /\b(?:government(?: issued)?|state|civil|emirates) id\b/,
  /\btax(?:payer)? (?:id|identification|file|number|no\.|#)|(?<!\b(?:with|of|on|about|in|under) the )\btax code\b|\btaxpayer code\b/,
  /\b(?:identity|identification) (?:card|number|document|no\.|#)/,
  /(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job) )\bid(?: (?:card|number|no\.)| ?#)/,
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit)(?: document)? ?(?:number|num\b|nr\b|no\.|#|id\b)/,
  /\biban\b/,
  /\bbank(?:ing)? (?:account|details|information|info|name|code|branch)\b/,
  /\byour bank\b|\b(?:checking|chequing|savings) account\b|\bpayment card\b/,
  // A social site's account, and a card an employer, a school or a shop gives, have no bank's number.
  /\b(?:(?<!\b(?:twitter|github|gitlab|linkedin|instagram|facebook|social media|email) )account|(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?) )card|routing|transit) ?(?:number|num\b|nr\b|no\.|#)/,
  /\ba c ?(?:number|num\b|no\b|#)|\bacct\.? ?(?:number|num\b|no\b|#)|\baba (?:number|no\b|#|routing)/,
  /\bname of (?:the |your )?bank\b|\b(?:select|choose|pick|enter) (?:the |your )?bank\b/,
  /\botp\b|\bone time (?:code|pin)\b/,
  /\bdl ?(?:number|no\b|#)|\bdriv(?:er'?s?|ing) lic\.? ?(?:number|no\b|#)/,
  /\b(?:nric|hkid|aadhaa?r)\b|\b(?:ic|pan|pps) (?:number|no\b|#)|\bpan card\b/,
  /(?<!\bgreen )\b(?:account|card) ?holder\b/,
  /\bname on (?:the |your )?(?:(?:credit|debit) )?card\b/,
  /\bcard'?s? exp(?:ir|\b)/,
  /\bcard (?:security|verification)\b/,
  /\bsecurity code\b(?! (?:reviews?|analysis|audits?|scanning)\b)/,
  // A job's title, as "Credit Card Risk Analyst" is, names a credit card before the work.
  /\b(?:credit|debit) card\b(?! (?:risk|fraud|analysts?|operations|products?|managers?|specialists?|services|processing|industry|sales)\b)/,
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
const WARNING = /\b(?:do not|don't|dont|never|avoid|no need to)\b|(?:^| )(?:لا ت|(?:بدون|دون) ذكر)/;

// A "no" after the thing's name asks for its number, as "Passport no (required)" does, but a "No"
// in a group named "Passport" is an answer.
const OWN_NUMBER =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|(?<!\b(?:twitter|github|gitlab|linkedin|instagram|facebook|social media|email) )account|routing|(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?) )card|transit|iban)(?: document)? no\b(?! (?:longer|more|later|matter)\b)/;

// A short name, as "Number" under "Card" or "التاريخ" under "الميلاد", names the field with its
// group's words, read either way round. A number, as "Number" under "Passport details" or "License
// no" under "Driver's license", is the number of the document its group names.
const NUMBER_NAME =
  /^(?:if (?:yes|so),? )?(?:number|num|no\.|nr\.?|#|id|(?:licen[cs]e|document|permit|card) (?:number|num|no\.?|nr\.?|#))$|^(?:ال)?رقم(?: (?:ال)?(?:وثيقه|تصريح|مستند|بطاقه|رخصه))?$/;
const SHORT_NAME =
  /^(?:number|num|no\.|nr\.?|#|id|code|date|day|month|year|holder|name|expiry(?: date)?|expiration(?: date)?|exp\.?(?: date)?|mm yy(?:yy)?|(?:تاريخ )?(?:ال)?انتهاء(?: (?:ال)?صلاحيه)?|(?:تاريخ )?(?:ال)?صلاحيه|رقم|الرقم|تاريخ|التاريخ|يوم|اليوم|شهر|الشهر|سنه|السنه|اسم|الاسم)$/;
const DOCUMENT =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|id card|identity card)\b|جواز|هويه(?! (?:الموظف|الطالب))|رخصه (?:ال)?(?:قياده|سياقه|سواقه|سائق)|^(?:ال)?اقامه$|(?:تصريح|بطاقه|بيانات|معلومات|تفاصيل) (?:ال)?اقامه/;

// A question whether the person holds the thing, as "Do you hold a passport?" or "هل لديك جواز
// سفر؟" is, asks for no number when a choice of yes or no answers it.
const HOLDS_IT =
  /^(?:do|does|did) you (?:currently )?(?:have|hold|own|possess|carry)\b|^have you (?:got|ever had|ever held)\b|^هل (?:لديك|عندك|تملك|تحمل|معك)/;
const ANSWER = /^(?:yes|no)\b|^(?:نعم|لا)(?: |$)/;
// A question whether the person holds the thing that goes on to ask for it, as "if yes, select your
// bank" does.
const REQUEST =
  /\b(?:select|choose|pick|enter|provide|which|if yes|if so)\b|(?:^| )(?:اختر|اختار|حدد|ادخل|اكتب|ان وجد|اذا نعم|ان كان|اذا كان)(?!\p{L})/u;
const TEXT_ROLES = new Set(["textbox", "searchbox", "spinbutton"]);

// Arabic, matched after `plainWords`: a password, a date of birth, an ID's number, an account.
const ARABIC = [
  "كلمه المرور",
  "كلمه السر",
  "كلمه مرور",
  "رمز المرور",
  "تاريخ الميلاد",
  "تاريخ ميلاد",
  "رقم جواز",
  "رقم الجواز",
  "الرقم القومي",
  "رقم قومي",
  "الرقم الوطني",
  "رقم وطني",
  "السجل المدني",
  "سجل مدني",
  "البطاقه المدنيه",
  "الرقم المدني",
  "رقم مدني",
  "رقم الاقامه",
  "رقم تصريح الاقامه",
  "رقم تصريح اقامه",
  "رقم اقامه",
  "هويه مقيم",
  "الضمان الاجتماعي",
  "التامين الاجتماعي",
  "التامينات الاجتماعيه",
  "الرقم الضريبي",
  "رقم ضريبي",
  "الهويه الوطنيه",
  "هويه وطنيه",
  "بطاقه الهويه",
  "بطاقه هويه",
  "الهويه الاماراتيه",
  "سنه الميلاد",
  "سنه ميلاد",
  "عام الميلاد",
  "عام ميلاد",
  "شهر الميلاد",
  "شهر ميلاد",
  "يوم الميلاد",
  "يوم ميلاد",
  "تاريخ الولاده",
  "تاريخ ولاده",
  "كلمه سر",
  "الرقم السري",
  "رقم سري",
  "رمز سري",
  "الرمز السري",
  "رقم الحساب",
  "رقم حساب",
  "الحساب البنكي",
  "الحساب المصرفي",
  "حساب بنكي",
  "حساب مصرفي",
  "صاحب الحساب",
  "البيانات البنكيه",
  "بيانات بنكيه",
  "تفاصيل البنك",
  "بيانات البنك",
  "معلومات البنك",
  "المعلومات البنكيه",
  "معلومات بنكيه",
  "البيانات المصرفيه",
  "بيانات مصرفيه",
  "المعلومات المصرفيه",
  "معلومات مصرفيه",
  "رمز الامان",
  "رمز امان",
  "متي ولدت",
  "اسم البنك",
  "اسم المصرف",
  "ايبان",
  "اي بان",
  "رمز السويفت",
  "رمز سويفت",
  "رقم البطاقه",
  "رقم بطاقه",
  "بطاقه ائتمان",
  "بطاقه الائتمان",
  "بطاقه خصم",
  "بطاقه الخصم",
  "بطاقه بنكيه",
  "البطاقه البنكيه",
  "حامل البطاقه",
  "صاحب البطاقه",
  "الرقم الشخصي",
  "رقم شخصي",
  "الاسم علي البطاقه",
  "انتهاء البطاقه",
  "صلاحيه البطاقه",
];

// An ID's number, but for one an employer or a school gives, as "رقم هوية الموظف" is.
const ARABIC_PATTERNS = [
  /رقم (?:ال)?هويه(?! (?:الموظف|الطالب))/,
  /رقم رخصه (?:ال)?(?:قياده|سياقه|سواقه|سائق)/,
  /اسم (?:بنك|مصرف)(?:ك|كم)(?!\p{L})/u,
  /(?:اختر|اختار|حدد) (?:اسم )?(?:ال)?(?:بنك|مصرف)/,
  /رمز (?:\S+ )?لمره واحده/,
  /(?:ال)?بطاقه (?:تاريخ )?(?:ال)?(?:انتهاء|صلاحيه)/,
  /انتهاء(?: (?:ال)?صلاحيه)? (?:ال)?بطاقه/,
];

// A bank alone is the person's bank, and "رقم الرخصة" alone is a driving licence's number, with more
// words a licence for work.
const WHOLE = new Set(["bank", "البنك", "المصرف", "بنك", "مصرف", "رقم الرخصه", "رقم رخصه"]);

const AUTOCOMPLETE = new Set(["current-password", "new-password", "bday", "one-time-code"]);
const AUTOCOMPLETE_STARTS = ["bday-", "cc-"];

/** A name as the page wrote it, and in plain words. */
interface Words {
  readonly written: string;
  readonly plain: string;
}

/**
 * `text` in lower case, with one space between words, one kind of apostrophe, no marks of
 * direction, a hyphen, a slash, a colon or a required mark as a space, and Arabic without its marks
 * and with one form of each letter that pages write in several.
 */
function plainWords(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[\u200B-\u200F\u061C\u2066-\u2069\uFEFF]/g, "")
    .replaceAll(/[-‐‑‒–—_/:*]/g, " ")
    .replaceAll(/[‘’ʼ`]/g, "'")
    .replaceAll(/[ً-ٰٟـ]/g, "")
    .replaceAll(/[أإآٱ]/g, "ا")
    .replaceAll("ى", "ي")
    .replaceAll("ة", "ه")
    .replaceAll(/\s+/g, " ")
    .trim();
}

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

/** `plain` without what it holds in brackets. */
const outsideBrackets = (plain: string): string =>
  plain
    .replaceAll(/\([^)]*\)/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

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
    .replaceAll(ASKING, " ")
    .replaceAll(ARABIC_ASKING, " ")
    .replaceAll(/[؟?.،,!؛]/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();

/** `plain` with Arabic's "your" and "my" read as "the", as "رقم بطاقتك" reads "رقم بطاقه". */
const ownForm = (plain: string): string =>
  plain.replaceAll(/(\p{L}{2,})ت(?:ك|كم|كن|ي)(?![\p{L}\p{N}])/gu, "$1ه");

/** Whether `plain`, as it is or in its own form, names the thing in Arabic or as a whole name. */
const namesIt = (plain: string): boolean =>
  [plain, ownForm(plain)].some(
    (form) =>
      ARABIC.some((phrase) => form.includes(phrase)) ||
      ARABIC_PATTERNS.some((pattern) => pattern.test(form)) ||
      WHOLE.has(wholeName(form)),
  );

/** Whether `words` name a government ID, a date of birth, bank details or a password. */
function asksForIt({ written, plain }: Words): boolean {
  const short = wordCount(plain) <= SHORT_WORDS;
  return (
    ENGLISH.some((pattern) => pattern.test(plain)) ||
    OWN_NUMBER.test(plain) ||
    CAPITALS.test(written) ||
    SHORT_OR_BESIDE.some(({ word, beside }) => word.test(plain) && (short || beside.test(plain))) ||
    namesIt(plain)
  );
}

// A question ends at its mark, and a sentence at its stop, but not a letter's, as in "U.S.".
const QUESTION_END = /[?؟]|(?<!(?:^|[ .])\p{L})\.(?= |$)/u;

/** What `text` says after its first question or sentence. */
const restAfter = (text: string): string => {
  const end = text.search(QUESTION_END);
  return end < 0 ? "" : text.slice(end + 1).trim();
};

/** Whether `words` ask whether the person holds the thing, and say nothing after it. */
const asksIfHeld = ({ plain }: Words): boolean =>
  HOLDS_IT.test(plain) && outsideBrackets(restAfter(plain)) === "" && !REQUEST.test(plain);

/** Whether the agent only chooses in `field`: a combobox takes typing unless it is a select. */
function choosesOnly({ role, tag }: FieldWords): boolean {
  if (role === undefined || TEXT_ROLES.has(role)) return false;
  return role !== "combobox" || tag?.toLowerCase() === "select";
}

/** What `words` hold in brackets, as "Card" in "Payment method (Card)". */
const inBrackets = ({ written }: Words): Words[] =>
  (written.match(/\([^)]*\)/g) ?? []).map((inner) => wordsOf(inner.slice(1, -1)));

/** `words` without a last word as "details", as "Card details" names the card. */
const lessDetails = ({ written, plain }: Words): Words => ({
  written: written.replace(/\s+(?:details|information|info)$/i, ""),
  plain: plain.replace(/ (?:details|information|info)$/, ""),
});

/** Whether a short name of `own`, read with a group of `groups`, names the field. */
function shortNameAsks(own: readonly Words[], groups: readonly Words[]): boolean {
  // A bracket may hide what names the field, as "(optional)" does, or say it, as "(passport)" does.
  const names = [...own, ...own.map(bare)];
  const around = groups.flatMap((group) => [group, lessDetails(bare(group)), ...inBrackets(group)]);
  return (
    names.some(
      (name) =>
        SHORT_NAME.test(name.plain) &&
        around.some((group) => asksForIt(joined(group, name)) || asksForIt(joined(name, group))),
    ) ||
    names.some(
      (name) => NUMBER_NAME.test(name.plain) && around.some((group) => DOCUMENT.test(group.plain)),
    )
  );
}

/** `words` up to the warning they hold, or nothing when the warning starts them. */
function beforeWarning({ written, plain }: Words): Words | undefined {
  const at = plain.search(WARNING);
  if (at < 0) return { written, plain };
  const before = plain.slice(0, at).trim();
  if (before === "") return undefined;
  const cut = written
    .toLowerCase()
    .replaceAll(/[‘’ʼ`]/g, "'")
    .search(WARNING);
  return { written: cut < 0 ? "" : written.slice(0, cut), plain: before };
}

/** The names `field` gives itself: its own and its placeholder, a text area's up to its warning. */
function ownNames(field: FieldWords): Words[] {
  const name = wordsOf(field.name);
  if (field.placeholder === undefined) return [name];
  const placeholder = wordsOf(field.placeholder);
  const kept = field.tag?.toLowerCase() === "textarea" ? beforeWarning(placeholder) : placeholder;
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
  return (
    own.some((words) => !(choice && asksIfHeld(words)) && asksForIt(words)) ||
    asking.some((words) => asksForIt(words)) ||
    shortNameAsks(own, asking)
  );
}
