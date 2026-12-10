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
  /\bd\.? ?o\.? ?b\b/,
  /\b(?:social security|social insurance|national insurance)\b/,
  /\b(?:ssn|itin|nino|ni number|qid|iqama)\b/,
  /\bnational id(?:entity|entification)?\b/,
  /\b(?:government(?: issued)?|state|civil|emirates) id\b/,
  /\btax(?:payer)? (?:id|identification|file)\b/,
  /\b(?:identity|identification) (?:card|number|document)\b/,
  /(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job) )\bid (?:card|number|no\.|#)/,
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit)(?: document)? ?(?:number|num\b|nr\b|no\.|#)/,
  /\biban\b/,
  /\bbank(?:ing)? (?:account|details|information|info|name|code|branch)\b/,
  /\b(?:account|routing|card|transit) ?(?:number|num\b|nr\b|no\.|#)/,
  /\b(?:account|card) ?holder\b/,
  /\bname on (?:the )?card\b/,
  /\bcard expir/,
  /\bcard (?:security|verification)\b/,
  /\bsecurity code\b/,
  /\bsort code\b/,
  /\bswift (?:code|number)\b(?! samples?\b)/,
  /\b(?:bsb|ifsc)\b/,
  /\b(?:credit|debit) card\b/,
  /\b(?:cvv|cvc|cvn|csc)2?\b/,
];

// SIN and TIN are English words too, so they count only as the page writes them, in capitals.
const CAPITALS = /\b(?:SIN|TIN)\b/;

// BIC is a company's name too, so it counts in a short name or beside a bank's words.
const BIC = /\bbic\b/;
const BANK_WORDS = /\b(?:bank|iban|swift)/;

// A name that ends in "no" asks for the number, as "Passport no (required)" does, but a "No" in a
// group named "Passport" is an answer.
const OWN_NUMBER =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|account|routing|card|transit|iban)(?: document)? no(?:$| \()/;

// A short name, as "Number" under "Card" or "التاريخ" under "الميلاد", names the field with its
// group's words, read either way round. "Number" under "Passport details" names the document's.
const SHORT_NAME =
  /^(?:number|no\.|nr\.?|#|id|code|date|day|month|year|holder|name|expiry|رقم|الرقم|تاريخ|التاريخ|يوم|اليوم|شهر|الشهر|سنه|السنه|اسم|الاسم)$/;
const DOCUMENT =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|id card|identity card)\b|جواز|هويه|رخصه (?:القياده|السياقه|السواقه)|^(?:ال)?اقامه$|(?:تصريح|بطاقه) (?:ال)?اقامه/;

// A question whether the person holds the thing, as "Do you hold a passport?" or "هل لديك جواز
// سفر؟" is, asks for no number when a choice of yes or no answers it.
const HOLDS_IT =
  /^(?:do|does|did) you (?:currently )?(?:have|hold|own|possess|carry)\b|^have you (?:got|ever had|ever held)\b|^هل (?:لديك|عندك|تملك|تحمل|معك)/;
const ANSWER = /^(?:yes|no)\b|^(?:نعم|لا)(?: |$)/;
const TEXT_ROLES = new Set(["textbox", "searchbox", "spinbutton"]);

// Arabic, matched after `plainWords`: a password, a date of birth, an ID's number, an account.
const ARABIC = [
  "كلمه المرور",
  "كلمه السر",
  "كلمه مرور",
  "رمز المرور",
  "تاريخ الميلاد",
  "تاريخ ميلاد",
  "رقم الهويه",
  "رقم هويه",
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
  "رقم اقامه",
  "هويه مقيم",
  "رقم رخصه القياده",
  "رقم رخصه السياقه",
  "رقم رخصه السواقه",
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
  "الاسم علي البطاقه",
  "انتهاء البطاقه",
  "صلاحيه البطاقه",
];

// "رقم الرخصة" alone is a driving licence's number, and with more words a licence for work.
const ARABIC_WHOLE = new Set(["رقم الرخصه"]);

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

/** Whether `words` name a government ID, a date of birth, bank details or a password. */
function asksForIt({ written, plain }: Words): boolean {
  return (
    ENGLISH.some((pattern) => pattern.test(plain)) ||
    OWN_NUMBER.test(plain) ||
    CAPITALS.test(written) ||
    (BIC.test(plain) && (plain.split(" ").length <= 4 || BANK_WORDS.test(plain))) ||
    ARABIC.some((phrase) => plain.includes(phrase)) ||
    ARABIC_WHOLE.has(plain)
  );
}

/** Whether the agent only chooses in `field`: a combobox takes typing unless it is a select. */
function choosesOnly({ role, tag }: FieldWords): boolean {
  if (role === undefined || TEXT_ROLES.has(role)) return false;
  return role !== "combobox" || tag?.toLowerCase() === "select";
}

/** Whether a short name of `own`, read with a group of `groups`, names the field. */
function shortNameAsks(own: readonly Words[], groups: readonly Words[]): boolean {
  return own.some(
    (name) =>
      SHORT_NAME.test(name.plain) &&
      groups.some(
        (group) =>
          asksForIt(joined(group, name)) ||
          asksForIt(joined(name, group)) ||
          DOCUMENT.test(group.plain),
      ),
  );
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
  const own = field.placeholder === undefined ? [name] : [name, wordsOf(field.placeholder)];
  const groups = (field.groups ?? []).map(wordsOf);
  // A choice named by the question answers it, and so does a "Yes" in a group the question names.
  const answers = choice && ANSWER.test(name.plain);
  return (
    own.some((words) => !(choice && HOLDS_IT.test(words.plain)) && asksForIt(words)) ||
    groups.some((words) => !(answers && HOLDS_IT.test(words.plain)) && asksForIt(words)) ||
    shortNameAsks(own, groups)
  );
}
