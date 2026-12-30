// What the made-up person answers on a form of any site, in the language of its question. Every
// fact here is invented (AGENTS.md, rule 8).

import { CHOOSE_ABROAD, TOLD_ABROAD, YES_ABROAD } from "./any-words.ts";

type Said = readonly [asks: RegExp, english: string, arabic?: string];

/** The first that fits a question's words is its answer, so the narrower ones come first. */
const TEXTS: readonly Said[] = [
  [/e-?mail|بريد|[إا]يميل/i, "rana.haddad@example.com"],
  [/phone code/i, "Ireland (+353)"],
  [/phone|mobile|هاتف|جوال|واتساب/i, "0851234567"],
  [/linkedin/i, "https://www.linkedin.com/in/rana-haddad-example"],
  [/website|github|portfolio|\burl\b|موقعك/i, "https://rana-haddad.example"],
  [/registration number|utr number/i, "N/A"],
  [/salary|compensation|الراتب/i, "4000"],
  [/hours/i, "40"],
  [/notice period/i, "4"],
  [/years|سنوات/i, "5"],
  [/ month$/i, "6"],
  [/ year$/i, "2021"],
  [/post ?code|postal|\bzip\b|الرمز البريدي/i, "02152"],
  [/\bdate\b|تاريخ/i, "2026-06-01"],
  [/address|العنوان/i, "12 Garden Row", "12 شارع الحديقة"],
  [/country|الدولة|البلد/i, "Ireland", "أيرلندا"],
  [/nationality|جنسي/i, "Irish", "أيرلندية"],
  [/ethnic/i, "Prefer not to say"],
  [/\bcity\b|town|المدينة|السكن/i, "Dublin", "دبلن"],
  [/\bstate\b|province|county/i, "Leinster"],
  [/school|college|university|الجامعة/i, "Trinity College Dublin", "كلية ترينتي"],
  [/employer|company|organi[sz]ation|body|establishment/i, "Orchard Lane"],
  [/title|position|post\b|role|المسمى|الوظيفة/i, "Support engineer", "مهندسة دعم فني"],
  [/specialit|discipline|qualification|التخصص/i, "Computer science", "علوم الحاسب"],
  [/المؤهل/, "بكالوريوس"],
  [/grade|level/i, "2:1"],
  [/vor- und nachname|first and last name/i, "Rana Haddad"],
  [/vorname|first name|given name|الاسم الأول/i, "Rana", "رنا"],
  [/nachname|familienname|last name|surname|family name|اسم العائلة/i, "Haddad", "حداد"],
  [/name|الاسم|اسمك/i, "Rana Haddad", "رنا سمير نبيل حداد"],
];

const LONG: Said = [
  /./,
  "I answered support questions at Orchard Lane from 2021 and wrote its fault reports.",
  "أجبت عن أسئلة الدعم في شركة أورتشارد لين منذ عام 2021 وكتبت تقارير أعطالها.",
];

const inArabic = (words: string) => /\p{Script=Arabic}/u.test(words);

// Words of an English question, some of which look like a word of another language, such as "data".
const ENGLISH = /\b(the|you|your|have|with|what|which|how|please|experience)\b/i;

/** What the made-up person writes for a question that says `label`. */
export function writtenFor(label: string): string {
  const known = ENGLISH.test(label) || TEXTS.some(([asks]) => asks.test(label));
  const abroad = known ? undefined : TOLD_ABROAD.find(([asks]) => asks.test(label));
  if (abroad !== undefined) return abroad[1];
  const [, english, arabic] = TEXTS.find(([asks]) => asks.test(label)) ?? LONG;
  return inArabic(label) ? (arabic ?? english) : english;
}

const LIKED = [
  /^(yes|نعم)$|\byes$/i,
  YES_ABROAD,
  /^ireland/i,
  /prefer not|not (wish|want) to|decline/i,
  /^other$|أخرى/i,
];
// A line that says to choose, or a dash, is no answer.
const BLANK =
  /^[^\p{L}\p{N}]*$|^nothing selected$|^\P{L}*no selection\P{L}*$|^\P{L}*(?:please )?(?:select|choose|pick)\b|^\P{L}*(?:اختر|يرجى|الرجاء)/iu;

/** The option the made-up person takes of a list, which is never the line that says to choose. */
export function takenOf(options: readonly string[]): string | undefined {
  const offered = options
    .map((one) => one.trim())
    .filter((one) => !BLANK.test(one) && !CHOOSE_ABROAD.test(one));
  return LIKED.flatMap((likes) => offered.find((one) => likes.test(one)) ?? [])[0] ?? offered[0];
}
