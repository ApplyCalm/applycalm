// Layer 1 of the action guard for the fields only the person fills: a government ID, a date of
// birth, bank details or a password (README; ARCHITECTURE §4.4). It reads the words a read shows,
// in English and Arabic, and a field's type and autocomplete, which hold in every language.

/** What the guard reads of a field to tell whether it is the person's to fill. */
export interface FieldWords {
  /** The accessible name the read shows. */
  readonly name: string;
  /** The names of the groups the read shows around the field, outermost first. */
  readonly groups?: readonly string[];
  /** The `type` attribute, when the field has one. */
  readonly type?: string;
  /** The `autocomplete` attribute, when the field has one. */
  readonly autocomplete?: string;
}

// English, matched in lower case. A passport or licence counts only by its number, so a question
// whether the person has one stays the agent's.
const ENGLISH = [
  /\bpass(?:word|code|phrase)\b/,
  /\b(?:date|day|month|year) of birth\b/,
  /\bbirth ?(?:date|day)\b/,
  /\bd\.?o\.?b\b/,
  /\b(?:social security|social insurance|national insurance)\b/,
  /\bssn\b/,
  /\bnational id(?:entity|entification)?\b/,
  /\btax(?:payer)? (?:id|identification|file)\b/,
  /\b(?:identity|identification) (?:card|number|document)\b/,
  /\bid (?:card|number)\b/,
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit) ?(?:number|num\b|nr\b|no\.|#)/,
  /\biban\b/,
  /\bbank(?:ing)? (?:account|details|information|info)\b/,
  /\b(?:account|routing|card) (?:number|no\.|#)/,
  /\bsort code\b/,
  /\bswift (?:code|number)\b/,
  /\bbic\b/,
  /\b(?:credit|debit) card\b/,
  /\b(?:cvv|cvc)\b/,
];

// A name that ends in "no" asks for the number, as "Passport no" does, but a "No" in a group
// named "Passport" is an answer.
const OWN_NUMBER = /\b(?:passport|licen[cs]e) no$/;

// Arabic, matched after `plainArabic`: a password, a date of birth, an ID's number, an account.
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
  "الضمان الاجتماعي",
  "رقم الحساب",
  "رقم حساب",
  "الحساب البنكي",
  "الحساب المصرفي",
  "ايبان",
  "رقم البطاقه",
  "رقم بطاقه",
];

const AUTOCOMPLETE = new Set(["current-password", "new-password", "bday"]);
const AUTOCOMPLETE_STARTS = ["bday-", "cc-"];

/**
 * `text` in lower case, with one space between words, one kind of apostrophe, and Arabic without
 * its marks and with one form of each letter that pages write in several.
 */
function plainWords(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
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

/** Whether `field` asks for a government ID, a date of birth, bank details or a password. */
export function isSensitive(field: FieldWords): boolean {
  if (field.type?.toLowerCase() === "password") return true;
  if (field.autocomplete !== undefined && sensitiveToken(field.autocomplete)) return true;
  const words = plainWords([...(field.groups ?? []), field.name].join(" "));
  return (
    ENGLISH.some((pattern) => pattern.test(words)) ||
    OWN_NUMBER.test(plainWords(field.name)) ||
    ARABIC.some((phrase) => words.includes(phrase))
  );
}
