// Layer 1 of the action guard for the fields only the person fills: a government ID, a date of
// birth, bank details or a password (README; ARCHITECTURE §4.4). It reads the words a read shows,
// in English and Arabic, and a field's type and autocomplete, which hold in every language.

/** What the guard reads of a field to tell whether it is the person's to fill. */
export interface FieldWords {
  /** The accessible name the read shows. */
  readonly name: string;
  /** The role the read shows, which tells a choice from a field the agent types into. */
  readonly role?: string;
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
  /\bd\.?o\.?b\b/,
  /\b(?:social security|social insurance|national insurance)\b/,
  /\b(?:ssn|sin|tin|itin|nino|ni number|qid|iqama)\b/,
  /\bnational id(?:entity|entification)?\b/,
  /\b(?:government(?: issued)?|state|civil|emirates) id\b/,
  /\btax(?:payer)? (?:id|identification|file)\b/,
  /\b(?:identity|identification) (?:card|number|document)\b/,
  /(?<!\b(?:employee|student|candidate|applicant|referral|staff|member|badge|job) )\bid (?:card|number)\b/,
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit)(?: document)? ?(?:number|num\b|nr\b|no\.|#)/,
  /\biban\b/,
  /\bbank(?:ing)? (?:account|details|information|info|name)\b/,
  /\b(?:account|routing|card|transit) ?(?:number|no\.|#)/,
  /\b(?:account|card) ?holder\b/,
  /\bname on (?:the )?card\b/,
  /\bcard expir/,
  /\bsort code\b/,
  /\bswift (?:code|number)\b(?! samples?\b)/,
  /^bic$|\bbic (?:code|number)\b|\b(?:swift bic|bic swift)\b/,
  /\b(?:bsb|ifsc)\b/,
  /\b(?:credit|debit) card\b/,
  /\b(?:cvv|cvc|cvn|csc)2?\b/,
];

// A name that ends in "no" asks for the number, as "Passport no" does, but a "No" in a group
// named "Passport" is an answer.
const OWN_NUMBER =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|account|routing|card|iban) no$/;

// A name that is only "Number" asks for the number of the document its group names, as "Number"
// under "Passport" or "الرقم" under "جواز السفر" does.
const BARE_NUMBER = /^(?:number|no\.|nr\.?|#|رقم|الرقم)$/;
const DOCUMENT =
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|id card|identity card)\b|جواز|هويه|اقامه|رخصه/;

// A yes-or-no question, as "Do you hold a passport?" or "هل لديك جواز سفر؟" is, asks for no number
// when a choice answers it.
const YES_OR_NO =
  /^(?:do|does|did|have|has|are|is|was|were|will|would|can|could)(?: you| your)\b|^هل /;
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
  "الرقم الوطني",
  "السجل المدني",
  "رقم الاقامه",
  "رقم اقامه",
  "رقم رخصه",
  "رقم الرخصه",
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
  "شهر الميلاد",
  "يوم الميلاد",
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
  "البيانات البنكيه",
  "بيانات بنكيه",
  "تفاصيل البنك",
  "ايبان",
  "اي بان",
  "رمز السويفت",
  "رمز سويفت",
  "رقم البطاقه",
  "رقم بطاقه",
  "بطاقه ائتمان",
  "بطاقه الائتمان",
];

const AUTOCOMPLETE = new Set(["current-password", "new-password", "bday", "one-time-code"]);
const AUTOCOMPLETE_STARTS = ["bday-", "cc-"];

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

/** Whether `words`, plain, name a government ID, a date of birth, bank details or a password. */
function asksForIt(words: string): boolean {
  return (
    ENGLISH.some((pattern) => pattern.test(words)) ||
    OWN_NUMBER.test(words) ||
    ARABIC.some((phrase) => words.includes(phrase))
  );
}

/**
 * Whether `field` asks for a government ID, a date of birth, bank details or a password: by its
 * type or autocomplete, by its own name or placeholder, by a group's name, or as a bare number in
 * a group that names a document. Each name is read alone, so no words join across two of them.
 */
export function isSensitive(field: FieldWords): boolean {
  if (field.type?.toLowerCase() === "password") return true;
  if (field.autocomplete !== undefined && sensitiveToken(field.autocomplete)) return true;
  const choice = field.role !== undefined && !TEXT_ROLES.has(field.role);
  const name = plainWords(field.name);
  const groups = (field.groups ?? []).map(plainWords);
  const own = field.placeholder === undefined ? [name] : [name, plainWords(field.placeholder)];
  return (
    [...own, ...groups].some((words) => !(choice && YES_OR_NO.test(words)) && asksForIt(words)) ||
    (BARE_NUMBER.test(name) && groups.some((group) => DOCUMENT.test(group)))
  );
}
