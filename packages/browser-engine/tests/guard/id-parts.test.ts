// The names of an ID's parts, which say what they are of only under a heading that names the ID
// (ARCHITECTURE §4.4). Each line holds a language's ID, then the parts a form asks of it: its
// number or series, its date of issue and who issued it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksForOne,
  headsPrivate,
  isBareDate,
  isPartOfId,
  namesATopic,
} from "../../src/guard/id-parts.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

const PAGES = [
  "Passport: Number | Series | Series and number | Date | Date of issue | Issue date | Issued by | Issued on | Issuing authority | Place of issue | Valid until | Expiry date | Expiration | Exp. date | MM/YY | Number (as printed) | Date (dd/mm/yyyy)",
  "جواز السفر: الرقم | السلسلة | تاريخ الإصدار | جهة الإصدار | مكان الإصدار | صادر عن | تاريخ الانتهاء | الانتهاء | صلاحية | التاريخ",
  "Pasport: Nömrəsi | Seriya | Verilmə tarixi | Kim tərəfindən verilib | Bitmə tarixi",
  "পাসপোর্ট: নম্বর | সিরিজ | ইস্যুর তারিখ | ইস্যুকারী কর্তৃপক্ষ | মেয়াদ শেষের তারিখ",
  "Лична карта: Номер | Серия | Дата на издаване | Издадена от | Валидна до | Срок на валидност | Дата на изтичане",
  "护照: 号码 | 签发日期 | 签发机关 | 有效期至 | 到期日",
  "護照: 號碼 | 簽發日期 | 簽發機關 | 有效期至",
  "Osobna iskaznica: Broj | Serija | Datum izdavanja | Izdao | Vrijedi do | Datum isteka | Valjanost",
  "Občanský průkaz: Číslo | Série | Datum vydání | Vydal | Platnost do | Platnost",
  "Kørekort: Nummer | Udstedelsesdato | Udstedt af | Gyldig til | Udløbsdato",
  "Paspoort: Nummer | Afgiftedatum | Datum van afgifte | Afgegeven door | Geldig tot | Vervaldatum",
  "Isikutunnistus: Number | Seeria | Väljaandmise kuupäev | Väljaandja | Kehtiv kuni | Kehtivusaeg",
  "Henkilökortti: Numero | Myöntämispäivä | Myöntäjä | Voimassa asti | Voimassaoloaika",
  "Passeport: Numéro | Série | Date de délivrance | Délivré par | Délivré le | Valable jusqu'au | Expiration | Validité",
  "Personalausweis: Nummer | Serie | Ausstellungsdatum | Ausgestellt am | Ausgestellt von | Ausstellende Behörde | Gültig bis | Gültigkeit | Ablauf",
  "Διαβατήριο: Αριθμός | Σειρά | Ημερομηνία έκδοσης | Εκδούσα αρχή | Ισχύει έως | Λήξη",
  "דרכון: מספר | סדרה | תאריך הנפקה | הונפק על ידי | בתוקף עד | תפוגה",
  "पासपोर्ट: नंबर | सीरीज | जारी करने की तारीख | जारीकर्ता | जारी करने का स्थान | वैधता",
  "Útlevél: Száma | Sorozat | Kiállítás dátuma | Kiállító hatóság | Érvényes | Lejárat",
  "Paspor: Nomor | Seri | Tanggal terbit | Dikeluarkan oleh | Berlaku sampai | Masa berlaku",
  "Passaporto: Numero | Serie | Data di rilascio | Rilasciato da | Rilasciato il | Ente di rilascio | Valido fino al | Validità",
  "パスポート: 番号 | 発行日 | 発行機関 | 有効期限 | 満了日",
  "여권: 번호 | 발급일 | 발급기관 | 만료일 | 만료",
  "Personas apliecība: Numurs | Sērija | Izdošanas datums | Izdevējs | Derīga līdz | Derīguma termiņš",
  "Tapatybės kortelė: Numeris | Serija | Išdavimo data | Išdavė | Galioja iki | Galiojimas",
  "Pasport: Nombor | Siri | Tarikh dikeluarkan | Dikeluarkan oleh | Sah sehingga | Tarikh luput",
  "Førerkort: Nummer | Utstedelsesdato | Utstedt av | Gyldig til | Utløpsdato",
  "گذرنامه: شماره | سری | تاریخ صدور | محل صدور | صادر شده توسط | تاریخ انقضا | انقضا",
  "Dowód osobisty: Numer | Seria | Seria i numer | Data wydania | Wydany przez | Organ wydający | Ważny do | Termin ważności",
  "Passaporte: Número | Série | Data de emissão | Órgão emissor | Emitido por | Válido até | Vencimento",
  "Carte de identitate: Seria | Număr | Data eliberării | Eliberat de | Emisă de | Valabil până la | Data expirării",
  "Паспорт: Серия | Номер | Серия и номер | Дата выдачи | Кем выдан | Код подразделения | Действителен до | Дата окончания срока действия",
  "Лична карта: Број | Серија | Датум издавања | Издао | Важи до | Датум истека",
  "Lična karta: Broj | Serija | Datum izdavanja | Izdala | Važi do",
  "Občiansky preukaz: Číslo | Séria | Dátum vydania | Vydal | Platnosť do | Platnosť",
  "Pasaporte: Número | Serie | Fecha de expedición | Fecha de emisión | Expedido por | Lugar de expedición | Válido hasta | Caducidad",
  "Körkort: Nummer | Utfärdandedatum | Utfärdat av | Giltigt till | Utgångsdatum",
  "หนังสือเดินทาง: เลขที่ | วันที่ออก | ออกโดย | สถานที่ออก | วันหมดอายุ | หมดอายุ",
  "Pasaport: Numarası | Seri | Veriliş tarihi | Veren makam | Geçerlilik tarihi | Bitiş tarihi",
  "Паспорт: Серія | Номер | Серія та номер | Дата видачі | Ким видано | Орган, що видав | Орган видачі | Дійсний до | Термін дії",
  "پاسپورٹ: نمبر | سیریز | تاریخ اجراء | جاری کنندہ | مقام اجراء | تاریخ تنسیخ",
  "Hộ chiếu: Số | Ngày cấp | Nơi cấp | Cơ quan cấp | Có giá trị đến | Hết hạn",
];

for (const page of PAGES) {
  const [id = "", parts = ""] = page.split(": ");
  void test(`"${id}" heads an ID, and each part of it is known by its own name`, () => {
    assert.equal(headsPrivate(id), true, id);
    for (const part of parts.split(" | ")) assert.equal(isPartOfId(part), true, part);
  });
}

void test("a part's name asks for nothing of the person's by itself", () => {
  for (const name of ["Number", "Series", "Issued by", "Серія", "Орган, що видав", "Ngày cấp"])
    assert.equal(isSensitive({ name, role: "textbox" }), false, name);
});

void test("a field that names what it asks is no part of an ID", () => {
  const names =
    "First name|Email|Country of issue|Start date|Date available|Phone number|Number of years|Issued shares|Citizenship|Дата початку роботи|Номер телефону|Громадянство|Eintrittsdatum|Hausnummer|Fecha de inicio|開始日|";
  for (const name of names.split("|")) assert.equal(isPartOfId(name), false, name);
});

void test("a heading over an ID's details heads them, and one answer is told from the whole", () => {
  for (const words of ["Passport details", "Паспортні дані", "Personalausweis", "Identity card"]) {
    assert.equal(headsPrivate(words), true, words);
    assert.equal(asksForOne(words), false, words);
  }
  for (const words of ["Passport number", "Номер паспорта", "Date of birth"])
    assert.equal(asksForOne(words), true, words);
});

void test("a bare date is told from a date of issue, and from a number", () => {
  for (const name of ["Date", "Year", "MM/YYYY", "Дата", "Jahr", "السنة", "发证日期", "日付"])
    assert.equal(isBareDate(name), name !== "发证日期", name);
  for (const name of ["Number", "Nr.", "Date of issue", "Expiration", "Дата видачі", "Name"])
    assert.equal(isBareDate(name), false, name);
});

void test("a title that names a training, a job or a skill names a topic, and a hint does not", () => {
  const titles =
    "Your most recent training course|Training and certifications from your previous roles|Weiterbildungen und Kurse der letzten Jahre|Останнє місце роботи|Votre dernière formation professionnelle suivie|Sprachkenntnisse|آخر دورة تدريبية";
  for (const title of titles.split("|")) assert.equal(namesATopic(title), true, title);
  const hints =
    "Exactly as it is printed there|Only letters and digits without any spaces|So wie es dort gedruckt steht|Как напечатано на первой странице|Tel qu'il figure sur la première page";
  for (const hint of hints.split("|")) assert.equal(namesATopic(hint), false, hint);
});

void test("words that name nothing of the person's head none", () => {
  for (const words of ["Phone", "Last course", "Адреса", "Trabajo", "学歴", ""])
    assert.equal(headsPrivate(words), false, words);
});
