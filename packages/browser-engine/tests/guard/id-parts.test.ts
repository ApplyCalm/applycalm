// The names of an ID's parts, which say what they are of only under a heading that names the ID
// (ARCHITECTURE §4.4). Each line holds a language's ID, then the parts a form asks of it: its
// number or series, its date of issue and who issued it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksForOne,
  headsPrivate,
  isBareDate,
  isIdAlone,
  isPartOfId,
  namesATopic,
} from "../../src/guard/id-parts.ts";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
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

void test("a part is known in the words that ask for it, also where no space parts them", () => {
  const parts =
    "発行日を入力してください|発行機関をご入力ください|有効期限を選択してください|番号を入力してください|请输入签发日期|請填寫簽發機關|请选择有效期|请输入号码|발급일을 입력하세요|발급기관을 입력해 주세요|만료일은|번호를 입력하세요|กรุณากรอกวันที่ออก|โปรดระบุสถานที่ออก|กรุณากรอกเลขที่|Please enter the issue date|Введите серию|Lütfen veriliş tarihi giriniz";
  for (const name of parts.split("|")) assert.equal(isPartOfId(name), true, name);
  const dates =
    "日付を入力してください|年を選択してください|请输入日期|请选择年|날짜를 입력하세요|년도를 선택하세요|กรุณากรอกวันที่|โปรดเลือกปี|Enter the date";
  for (const name of dates.split("|")) assert.equal(isBareDate(name), true, name);
  for (const name of ["氏名を入力してください", "请输入姓名", "이름을 입력하세요", "กรุณากรอกชื่อ"])
    assert.equal(isPartOfId(name), false, name);
});

void test("a title that names a training, a job or a skill names a topic, and a hint does not", () => {
  const titles =
    "Your most recent training course|Training and certifications from your previous roles|Weiterbildungen und Kurse der letzten Jahre|Останнє місце роботи|Votre dernière formation professionnelle suivie|Sprachkenntnisse|آخر دورة تدريبية";
  for (const title of titles.split("|")) assert.equal(namesATopic(title), true, title);
  const hints =
    "Exactly as it is printed there|Only letters and digits without any spaces|So wie es dort gedruckt steht|Как напечатано на первой странице|Tel qu'il figure sur la première page";
  for (const hint of hints.split("|")) assert.equal(namesATopic(hint), false, hint);
});

void test("ID alone heads an ID, and the ID of a job or an employee does not", () => {
  for (const words of ["ID", "Id:", "I.D.", "Your ID"]) assert.equal(isIdAlone(words), true, words);
  for (const words of ["Proof of identity", "Photo ID"])
    assert.equal(headsPrivate(words), true, words);
  for (const words of ["Job ID", "Requisition ID", "Employee ID", "Application ID", "ID badge"])
    assert.equal(isIdAlone(words) || headsPrivate(words), false, words);
  // In a list it is an answer, as Idaho's short name is (list-captions.ts).
  assert.equal(asksForOne("ID"), false);
  assert.equal(isSensitive({ name: "ID", role: "textbox" }), false);
});

void test("words that name nothing of the person's head none", () => {
  for (const words of ["Phone", "Last course", "Адреса", "Trabajo", "学歴", ""])
    assert.equal(headsPrivate(words), false, words);
});

// The same labels in English, in Arabic and in each language of the word lists: one that asks for
// the date of issue, one for the series and the number, a year, one that asks for the issuer, one
// that asks for the date, and the titles of two other groups, a phone's and an education's.
const LABELS: Readonly<Record<string, string>> = {
  English:
    "Please enter the issue date | Series and number | Year | Enter the issuing authority | Enter the date | Phone | Education",
  Arabic:
    "يرجى إدخال تاريخ الإصدار | السلسلة والرقم | العام | أدخل جهة الإصدار | أدخل التاريخ | الهاتف | التعليم",
  Azerbaijani:
    "Zəhmət olmasa verilmə tarixini daxil edin | Seriya və nömrə | İl | Verən orqanı daxil edin | Tarixi daxil edin | Telefon | Təhsil",
  Bengali:
    "অনুগ্রহ করে ইস্যুর তারিখ লিখুন | সিরিজ ও নম্বর | বছর | ইস্যুকারী কর্তৃপক্ষ লিখুন | তারিখ লিখুন | ফোন | শিক্ষা",
  Bulgarian:
    "Моля, въведете дата на издаване | Серия и номер | Година | Въведете издаден от | Въведете дата | Телефон | Образование",
  Chinese: "请输入签发日期 | 序列号和号码 | 年份 | 请输入签发机关 | 请输入日期 | 电话 | 教育经历",
  Croatian:
    "Molimo unesite datum izdavanja | Serija i broj | Godina | Unesite mjesto izdavanja | Unesite datum | Telefon | Obrazovanje",
  Czech:
    "Zadejte prosím datum vydání | Série a číslo | Rok | Zadejte orgán vydání | Zadejte datum | Telefon | Vzdělání",
  Danish:
    "Angiv venligst udstedelsesdato | Serie og nummer | År | Angiv udstedt af | Angiv dato | Telefon | Uddannelse",
  Dutch:
    "Vul uw datum van afgifte in | Serie en nummer | Jaar | Vul afgegeven door in | Vul de datum in | Telefoon | Opleiding",
  Estonian:
    "Palun sisestage väljaandmise kuupäev | Seeria ja number | Aasta | Sisestage väljaandja | Sisestage kuupäev | Telefon | Haridus",
  Finnish:
    "Anna myöntämispäivä | Sarja ja numero | Vuosi | Syötä myöntäjän nimi | Anna päivämäärä | Puhelin | Koulutus",
  French:
    "Veuillez saisir la date de délivrance | Série et numéro | Année | Indiquer l'autorité de délivrance | Saisir la date | Téléphone | Formation",
  German:
    "Bitte Ausstellungsdatum eingeben | Serie und Nummer | Jahr | Bitte ausstellende Behörde angeben | Datum eingeben | Telefon | Ausbildung",
  Greek:
    "Παρακαλώ εισάγετε την ημερομηνία έκδοσης | Σειρά και αριθμός | Έτος | Συμπληρώστε την εκδούσα αρχή | Εισάγετε ημερομηνία | Τηλέφωνο | Εκπαίδευση",
  Hebrew:
    "נא להזין תאריך הנפקה | סדרה ומספר | שנה | נא להזין רשות מנפיקה | נא להזין תאריך | טלפון | השכלה",
  Hindi:
    "कृपया जारी करने की तिथि दर्ज करें | सीरीज और नंबर | वर्ष | जारीकर्ता दर्ज करें | तारीख दर्ज करें | फ़ोन | शिक्षा",
  Hungarian:
    "Kérjük, adja meg a kiállítás dátumát | Sorozat és szám | Év | Adja meg a kiállító hatóságot | Adja meg a dátumot | Telefon | Tanulmányok",
  Indonesian:
    "Silakan isi tanggal terbit | Seri dan nomor | Tahun | Masukkan tempat penerbitan | Masukkan tanggal | Telepon | Pendidikan",
  Italian:
    "Inserire la data di rilascio | Serie e numero | Anno | Indicare ente di rilascio | Inserire la data | Telefono | Istruzione",
  Japanese:
    "発行日を入力してください | 番号と発行日 | 年 | 発行機関を入力してください | 日付を入力してください | 電話 | 学歴",
  Korean:
    "발급일을 입력하세요 | 번호 및 발급일 | 년도 | 발급기관을 입력해 주세요 | 날짜를 입력하세요 | 전화 | 학력",
  Latvian:
    "Lūdzu, ievadiet izdošanas datumu | Sērija un numurs | Gads | Ievadiet izdevējiestādi | Ievadiet datumu | Tālrunis | Izglītība",
  Lithuanian:
    "Prašome įveskite išdavimo datą | Serija ir numeris | Metai | Nurodykite išdavusią įstaigą | Įveskite datą | Telefonas | Išsilavinimas",
  Malay:
    "Sila masukkan tarikh dikeluarkan | Siri dan nombor | Tahun | Masukkan tempat dikeluarkan | Masukkan tarikh | Telefon | Pendidikan",
  Norwegian:
    "Vennligst skriv inn utstedelsesdato | Serie og nummer | År | Oppgi utstedt av | Oppgi dato | Telefon | Utdanning",
  Persian:
    "لطفا تاریخ صدور را وارد کنید | سری و شماره | سال | مرجع صدور را وارد کنید | تاریخ را وارد کنید | تلفن | تحصیلات",
  Polish:
    "Proszę podać datę wydania | Seria i numer | Rok | Podaj organ wydający | Podaj datę | Telefon | Wykształcenie",
  Portuguese:
    "Por favor, informe a data de emissão | Série e número | Ano | Informe o órgão emissor | Informe a data | Telefone | Educação",
  Romanian:
    "Vă rugăm să introduceți data eliberării | Seria și numărul | An | Introduceți emitent | Introduceți data | Telefon | Studii",
  Russian:
    "Пожалуйста, укажите дату выдачи | Серия и номер | Год | Укажите кем выдан | Введите дату | Телефон | Образование",
  Serbian:
    "Молимо унесите датум издавања | Серија и број | Година | Унесите место издавања | Унесите датум | Телефон | Образовање",
  Slovak:
    "Zadajte prosím dátum vydania | Séria a číslo | Rok | Uveďte miesto vydania | Zadajte dátum | Telefón | Vzdelanie",
  Spanish:
    "Por favor, introduzca la fecha de expedición | Serie y número | Año | Indique la autoridad expedidora | Ingrese la fecha | Teléfono | Formación",
  Swedish:
    "Vänligen fyll i utfärdandedatum | Serie och nummer | År | Ange utfärdare | Ange datum | Telefon | Utbildning",
  Thai: "กรุณากรอกวันที่ออก | หมายเลขและวันที่ออก | ปี | โปรดระบุหน่วยงานที่ออก | กรุณากรอกวันที่ | โทรศัพท์ | การศึกษา",
  Turkish:
    "Lütfen veriliş tarihi giriniz | Seri ve numara | Yıl | Veren makam girin | Tarih girin | Telefon | Eğitim",
  Ukrainian:
    "Будь ласка, вкажіть дату видачі | Серія та номер | Рік | Вкажіть орган видачі | Введіть дату | Телефон | Освіта",
  Urdu: "براہ کرم تاریخ اجراء درج کریں | سیریز اور نمبر | سال | جاری کنندہ درج کریں | تاریخ درج کریں | فون | تعلیم",
  Vietnamese:
    "Vui lòng nhập ngày cấp | Số và ngày cấp | Năm | Nhập nơi cấp | Nhập ngày | Điện thoại | Học vấn",
};

void test("the labels of an ID's parts are known in every language of the lists", () => {
  const languages = ["English", "Arabic", ...LANGUAGES.map(({ language }) => language)];
  assert.deepEqual(Object.keys(LABELS).toSorted(), languages.toSorted());
  const missed = Object.entries(LABELS).flatMap(([language, line]) => {
    const [issued = "", both = "", year = "", issuer = "", date = "", ...topics] =
      line.split(" | ");
    return [
      ...[issued, both, issuer].filter((name) => !isPartOfId(name) || isBareDate(name)),
      ...[year, date].filter((name) => !isBareDate(name)),
      ...topics.filter((title) => !namesATopic(title)),
    ].map((name) => `${language}: ${name}`);
  });
  assert.deepEqual(missed, []);
});
