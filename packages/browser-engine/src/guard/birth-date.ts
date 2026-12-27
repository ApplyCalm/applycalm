// The words of a birth date and of nothing else, after which a list with no name takes its question
// from its first option (first-option.ts; ARCHITECTURE §4.4). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { withCyrillicI } from "./cyrillic-i.ts";
import { fold } from "./fold.ts";
import { isAsking, isBareDate } from "./id-parts.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { inTables, onlyOf } from "./phrases.ts";

// A line for each language. "*" and the commas are as in the language tables (languages/shape.ts).
const BIRTH = [
  "date of birth, birth date, birthdate, birthday, dob, day of birth, month of birth, year of birth, birth day, birth month, birth year",
  "تاريخ الميلاد, تاريخ ميلاد, تاريخ ميلادك, تاريخ الولاده, تاريخ الازدياد, يوم الميلاد, شهر الميلاد, سنه الميلاد, عام الميلاد",
  "doğum tarixi, doğum tarixiniz, doğum günü, doğum ili, doğum ayı",
  "জন্ম তারিখ, জন্মতারিখ, জন্মের তারিখ, জন্মদিন, জন্ম সাল, জন্মের বছর, জন্মের মাস",
  "дата на раждане, рождена дата, ден на раждане, месец на раждане, година на раждане",
  "datum rođenja, dan rođenja, mjesec rođenja, mesec rođenja, godina rođenja",
  "datum narození, den narození, měsíc narození, rok narození",
  "fødselsdato, fødselsdag, fødselsår, fødselsmåned",
  "geboortedatum, geboortedag, geboortejaar, geboortemaand, datum van geboorte",
  "sünniaeg, sünnikuupäev, sünnipäev, sünniaasta, sünnikuu",
  "syntymäaika, syntymäpäivä, syntymävuosi, syntymäkuukausi",
  "date de naissance, jour de naissance, mois de naissance, année de naissance",
  "geburtsdatum, geburtstag, geburtsjahr, geburtsmonat",
  "ημερομηνία γέννησης, ημερομηνία γεννήσεως, ημέρα γέννησης, μήνας γέννησης, έτος γέννησης",
  "תאריך לידה, תאריך הלידה, יום לידה, חודש לידה, שנת לידה",
  "जन्म तिथि, जन्मतिथि, जन्म की तारीख, जन्म तारीख, जन्म दिनांक, जन्मदिनांक, जन्म की तिथि, जन्मदिन, जन्म वर्ष, जन्म माह",
  "születési dátum, születési idő, születési év, születési hónap, születési nap",
  "tanggal lahir, tgl lahir, tarikh lahir, bulan lahir, tahun lahir",
  "data di nascita, giorno di nascita, mese di nascita, anno di nascita",
  "dzimšanas datums, dzimšanas diena, dzimšanas gads, dzimšanas mēnesis",
  "gimimo data, gimimo diena, gimimo metai, gimimo mėnuo",
  "تاریخ تولد, روز تولد, ماه تولد, سال تولد",
  "data urodzenia, dzień urodzenia, miesiąc urodzenia, rok urodzenia",
  "data de nascimento, data nascimento, dia de nascimento, mês de nascimento, ano de nascimento",
  "data nașterii, data de naștere, ziua nașterii, luna nașterii, anul nașterii",
  "дата рождения, день рождения, месяц рождения, год рождения",
  "датум рођења, дан рођења, месец рођења, година рођења",
  "dátum narodenia, deň narodenia, mesiac narodenia, rok narodenia",
  "fecha de nacimiento, fecha nacimiento, día de nacimiento, mes de nacimiento, año de nacimiento",
  "födelsedatum, födelsedag, födelseår, födelsemånad",
  "doğum tarihi, doğum tarihiniz, doğum günü, doğum yılı, doğum ayı",
  "дата народження, день народження, місяць народження, рік народження",
  "تاریخ پیدائش, پیدائش کی تاریخ, یوم پیدائش, پیدائش کا سال, پیدائش کا مہینہ",
  "ngày sinh, ngày tháng năm sinh, tháng sinh, năm sinh",
];
const RUN_BIRTH = [
  "出生日期, 出生年月, 出生年月日, 出生年份, 出生月份, 出生日, 生日",
  "生年月日, 誕生日, 誕生年, 誕生月",
  "생년월일, 생일, 출생일, 출생연도, 출생년도, 출생월",
  "วันเกิด, วันเดือนปีเกิด, เดือนเกิด, ปีเกิด",
];
const phrases = (lists: readonly string[], unspaced: boolean) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));

const isOnlyBirth = onlyOf(
  [...phrases(BIRTH, false), ...phrases(RUN_BIRTH, true)],
  [
    ...phrases(["please, enter, select, choose, provide, your, the"], false),
    ...inTables(LANGUAGES, ({ asking }) => asking),
  ],
);

// A longer text is a sentence.
const LONGEST = 80;
const IN_BRACKETS = /\(([^()]*)\)|\[([^[\]]*)\]/g;

/** Whether `text` asks for a birth date and for nothing else, as "Date of birth (DD/MM/YYYY)" does. */
export function isBirthDate(text: string): boolean {
  if (text.length > LONGEST) return false;
  // A bracket may ask for more, as "(and passport number)" does, so only the form of a date goes.
  const own = withCyrillicI(text).replaceAll(
    IN_BRACKETS,
    (whole, round?: string, square?: string) => {
      return isBareDate(round ?? square ?? "") ? " " : whole;
    },
  );
  const folded = fold(own);
  return isOnlyBirth(folded) && !isAsking(folded);
}
