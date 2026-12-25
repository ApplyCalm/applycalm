// The parts of an ID, as "Series" and "Issued by", which say what they are of only under a heading
// that names the ID (heads.ts; ARCHITECTURE §4.4). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { isPart } from "../answer-words.ts";
import { fold } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { numbersOf } from "./number-forms.ts";
import { onlyOf } from "./phrases.ts";
import { isNumberName, isSensitive, namesADocument } from "./sensitive.ts";

// The series, the day of issue, who issued it, where, and how long it is good for, a line for each
// language. "*" and the commas are as in the language tables (languages/shape.ts).
const PARTS = [
  "date, day, month, year, series, serial, issue date, date of issue, date issued, issued, issued by, issued on, issued at, issued in, issuer, issuing authority, issuing office, issuing body, authority, place of issue, valid from, valid until, valid to, valid thru, valid through, expiry, expiry date, expiration date, date of expiry, expires, expires on",
  "تاريخ, التاريخ, يوم, اليوم, شهر, الشهر, سنه, السنه, سلسله, السلسله, تاريخ الاصدار, تاريخ اصدار, جهه الاصدار, جهه اصدار, مكان الاصدار, مكان اصدار, صادر عن, صادره عن, صادر من, صادره من, تاريخ الانتهاء, تاريخ انتهاء, تاريخ الصلاحيه, صالح حتى, صالحه حتى",
  "seriya*, verilmə tarixi, verildiyi tarix, kim tərəfindən verilib, verən orqan, etibarlıdır",
  "সিরিজ, ইস্যুর তারিখ, ইস্যু তারিখ, প্রদানের তারিখ, ইস্যুকারী কর্তৃপক্ষ, প্রদানকারী কর্তৃপক্ষ, মেয়াদ উত্তীর্ণের তারিখ",
  "серия, дата на издаване, издаден от, издадена от, издаден на, издадена на, място на издаване, валиден до, валидна до",
  "serija, datum izdavanja, izdao, izdala, izdano od, mjesto izdavanja, mesto izdavanja, tijelo izdavanja, vrijedi do, važi do",
  "série, datum vydání, vydal, vydáno, vydáno dne, místo vydání, orgán vydání, platnost do, platný do",
  "udstedelsesdato, udstedt, udstedt af, udstedt den, udstedelsessted, gyldig til",
  "serie, afgiftedatum, datum van afgifte, datum afgifte, afgegeven door, afgegeven op, plaats van afgifte, geldig tot, geldig tot en met",
  "seeria, väljaandmise kuupäev, väljaandja, välja andnud, kehtiv kuni",
  "sarja, myöntämispäivä, myöntäjä, myöntänyt viranomainen, voimassa asti, viimeinen voimassaolopäivä",
  "date de délivrance, date d'émission, délivré, délivrée, délivré par, délivrée par, délivré le, délivrée le, délivré à, délivrée à, autorité de délivrance, autorité, lieu de délivrance, valable jusqu'au, valide jusqu'au, date d'expiration",
  "ausstellungsdatum, ausgestellt, ausgestellt am, ausgestellt von, ausgestellt durch, ausstellende behörde, behörde, ausstellungsort, gültig bis, ablaufdatum",
  "σειρά, ημερομηνία έκδοσης, εκδούσα αρχή, αρχή έκδοσης, τόπος έκδοσης, ισχύει έως, ημερομηνία λήξης",
  "סדרה, תאריך הנפקה, תאריך הוצאה, הונפק על ידי, הונפק ב, מקום הנפקה, רשות מנפיקה, בתוקף עד, תוקף",
  "सीरीज, श्रृंखला, जारी करने की तारीख, जारी करने की तिथि, जारी तिथि, जारीकर्ता, जारी करने वाला प्राधिकारी, जारी करने का स्थान, समाप्ति तिथि",
  "sorozat, kiállítás dátuma, kiállítás kelte, kiállító hatóság, kiállította, kiállítás helye, érvényes, érvényesség, lejárat dátuma",
  "seri, tanggal terbit, tanggal penerbitan, tanggal dikeluarkan, dikeluarkan oleh, diterbitkan oleh, tempat dikeluarkan, tempat penerbitan, berlaku sampai, berlaku hingga",
  "data di rilascio, data rilascio, rilasciato, rilasciata, rilasciato da, rilasciata da, rilasciato il, rilasciata il, ente di rilascio, autorità, luogo di rilascio, valido fino al, valida fino al, scadenza, data di scadenza",
  "sērija, izdošanas datums, izdevējs, izdevējiestāde, izdota, izdošanas vieta, derīga līdz",
  "išdavimo data, išdavė, išduota, išdavusi įstaiga, išdavimo vieta, galioja iki",
  "siri, tarikh dikeluarkan, tarikh keluaran, tempat dikeluarkan, sah sehingga",
  "utstedelsesdato, utstedt, utstedt av, utstedt den, utstedelsessted",
  "سری, تاریخ صدور, محل صدور, صادر شده توسط, صادرکننده, مرجع صدور, تاریخ انقضا, تاریخ اعتبار",
  "data wydania, wydany przez, wydana przez, wydane przez, wydany, organ wydający, miejsce wydania, ważny do, ważna do, data ważności",
  "data de emissão, data de expedição, data da expedição, órgão emissor, órgão expedidor, emissor, emitido por, emitida por, expedido por, expedida por, entidade emissora, local de emissão, válido até, válida até, validade, data de validade",
  "data eliberării, data emiterii, eliberat, eliberată, eliberat de, eliberată de, emis de, emisă de, emitent, locul eliberării, valabil până la, valabilă până la",
  "дата выдачи, кем выдан, кем выдана, кем выдано, когда выдан, кем и когда выдан, выдан, выдана, орган выдавший документ, место выдачи, код подразделения, действителен до, срок действия",
  "серија, датум издавања, издао, издала, издато од, место издавања, важи до",
  "séria, dátum vydania, vydané, vydané dňa, miesto vydania, platnosť do",
  "fecha de expedición, fecha de emisión, expedido por, expedida por, emitido por, emitida por, expedido en, autoridad, autoridad emisora, autoridad expedidora, lugar de expedición, lugar de emisión, válido hasta, válida hasta, fecha de vencimiento, fecha de caducidad, vencimiento",
  "utfärdandedatum, utfärdad, utfärdat, utfärdad av, utfärdat av, utfärdare, utfärdandeort, giltig till, giltigt till, giltig till och med",
  "veriliş tarihi, veren makam, veren kurum, düzenlenme tarihi, düzenleyen, verildiği yer, geçerlilik tarihi, son geçerlilik tarihi",
  "дата видачі, ким видано, ким виданий, ким видана, коли виданий, коли видано, виданий, видано, орган що видав, орган видачі, місце видачі, дійсний до, строк дії",
  "سیریز, تاریخ اجراء, جاری کنندہ, جاری کرنے والا ادارہ, مقام اجراء, میعاد ختم ہونے کی تاریخ",
  "ngày cấp, nơi cấp, cơ quan cấp, cấp bởi, có giá trị đến, ngày hết hạn",
];
// The same in the languages that put no spaces between words.
const RUN_PARTS = [
  "签发日期, 簽發日期, 发证日期, 發證日期, 签发机关, 簽發機關, 发证机关, 發證機關, 签发地, 簽發地, 有效期, 有效期至, 有效期限",
  "発行日, 発行年月日, 交付日, 発行機関, 発行地, 発行国機関, 有効期限, 有効期間",
  "발급일, 발급일자, 발급기관, 발급처, 발급지, 만료일, 유효기간",
  "วันที่ออก, วันออกบัตร, ออกโดย, ออกให้โดย, หน่วยงานที่ออก, สถานที่ออก, วันหมดอายุ",
];
const phrases = (lists: readonly string[], unspaced: boolean) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));

const ASKING = phrases(
  ["please, enter, type, provide, your, my, the, and, document, number"],
  false,
);
const isOnlyParts = onlyOf(
  [...phrases(PARTS, false), ...phrases(RUN_PARTS, true), ...LANGUAGES.flatMap(numbersOf)],
  [...ASKING, ...LANGUAGES.flatMap(({ asking, and }) => phrases([asking, and], false))],
);

// A longer name is a sentence.
const LONGEST = 80;
// What a page puts in brackets after a name says how to write it, as "(as printed)" does.
const IN_BRACKETS = /\([^()]*\)|\[[^[\]]*\]/g;

/**
 * Whether `name` names a part an ID has and not whose, as "Number", "Date" and "Issued by" do in
 * any language of the word lists.
 */
export function isPartOfId(name: string): boolean {
  const own = name.replaceAll(IN_BRACKETS, " ").trim();
  if (!/[\p{L}№#]/u.test(own) || own.length > LONGEST) return false;
  const words = own.match(/[\p{L}\p{M}]+/gu) ?? [];
  return isNumberName(own) || isOnlyParts(fold(own)) || words.every(isPart);
}

/** Whether `words` over some fields name an ID, or ask for what only the person gives. */
export const headsPrivate = (words: string): boolean =>
  namesADocument(words) || isSensitive({ name: words });

/**
 * Whether `words` ask for one answer that only the person gives, as "Passport number" does and
 * "Passport details" does not.
 */
export const asksForOne = (words: string): boolean =>
  isSensitive({ name: words }) &&
  (!namesADocument(words) || words.split(/\s+/).some((word) => isNumberName(word)));
