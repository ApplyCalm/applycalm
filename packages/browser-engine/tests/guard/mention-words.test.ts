// What a line over some fields says of the ID it names: that it is asked for, that it isn't, or only
// that something is as in it (ARCHITECTURE §4.4). Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { drawn, field, heldIn, label, title } from "../read-lines.ts";

const FIELDS = ["Series", "Number", "Date", "House number"];
/** What a line holds of the fields after it: all an ID has, or only what no other thing has. */
const ALL = ["Series", "Number", "Date"];
const FEW = ["Series"];
const held = (line: string) => heldIn([field("Email"), label(line), ...drawn(...FIELDS)]);
const underTitle = (words: string) => heldIn([title(words), ...drawn(...FIELDS)]);

void test("a sentence that names an ID holds its parts, also where it asks with no verb", () => {
  const lines =
    "Your passport details are required.|Passport details are needed for the visa.|We need your passport details.|These are your passport details.|The following fields are about your passport.|Your national ID is required by law.|Passport of the main applicant only.|Your passport details must match your ticket.|Your passport must not have expired.|Do not leave your passport details empty.";
  for (const line of lines.split("|")) assert.deepEqual(held(line), ALL, line);
});

void test("a sentence that says no such thing is asked for holds little", () => {
  for (const line of ["We never ask for bank details.", "You do not need a passport."])
    assert.deepEqual(held(line), FEW, line);
});

void test("a denial with a condition, a second clause or a word of asking holds all", () => {
  const lines =
    "Your passport is not needed if you drive.|A visa is not needed but a passport.|A copy is not needed, your passport is.|Enter your passport, a visa is not needed.|A passport is not needed: enter your ID.|Your passport is not needed, only its number.|You do not need to translate your passport.|Passport number not required";
  for (const line of lines.split("|")) assert.deepEqual(held(line), ALL, line);
});

void test("a line that something is as in an ID holds all once it names a part of it, or ends in a colon", () => {
  const all =
    "Details as shown in your passport|Number and date as on your ID card|Exactly as in your passport:|Data as in your passport|Series as in your passport|As in your passport, number and date";
  for (const line of all.split("|")) assert.deepEqual(held(line), ALL, line);
  const few =
    "As shown in your passport|Your name as in your passport|As shown on an official ID card|Name as on your valid passport";
  for (const line of few.split("|")) assert.deepEqual(held(line), FEW, line);
});

void test("a title that puts details or a number to a document is no job's", () => {
  const all =
    "Engineer passport details|Passport officer details|Officer details of the passport|Passport officer number|Clerk: passport data|National ID Data Entry Operator|パスポート担当者情報";
  for (const words of all.split("|")) assert.deepEqual(underTitle(words), ALL, words);
  const few =
    "Passport office clerk|Driver (driving licence required)|Data Engineer (driving licence required)|Passport office clerk - contact information";
  for (const words of few.split("|")) assert.deepEqual(underTitle(words), FEW, words);
});

void test("a longer line that asks for an ID's details holds them, and another longer line none", () => {
  const all =
    "Please enter the details below exactly as shown in your passport|Please fill in the number and the date as printed in the passport you travel with";
  for (const line of all.split("|")) assert.deepEqual(held(line), ALL, line);
  const none =
    "Please upload a copy of your passport or of your ID card with the application|We keep the data of your passport for as long as the law tells us to";
  for (const line of none.split("|")) assert.deepEqual(held(line), [], line);
});

// In English, in Arabic and in each language of the word lists: "Your passport details are
// required.", "Details as in the passport", "As in the passport" and "The passport is not required."
// Thai ends no sentence with a mark, so a denial there holds all.
const LINES: Readonly<Record<string, string>> = {
  English:
    "Your passport details are required. | Details as in the passport | As in the passport | The passport is not required.",
  Arabic:
    "بيانات جواز السفر مطلوبة. | البيانات كما في جواز السفر | كما في جواز السفر | جواز السفر غير مطلوب.",
  Azerbaijani:
    "Pasport məlumatları tələb olunur. | Məlumatlar pasportda olduğu kimi | Pasportda olduğu kimi | Pasport tələb olunmur.",
  Bengali: "পাসপোর্টের তথ্য প্রয়োজন। | পাসপোর্ট অনুযায়ী তথ্য | পাসপোর্ট অনুযায়ী | পাসপোর্ট প্রয়োজন নেই।",
  Bulgarian:
    "Данните от паспорта са задължителни. | Данни както в паспорта | Както в паспорта | Паспорт не се изисква.",
  Chinese: "需要您的护照信息。 | 信息与护照一致 | 与护照一致 | 不需要护照。",
  Croatian:
    "Podaci iz putovnice su obavezni. | Podaci kao u putovnici | Kao u putovnici | Putovnica nije potrebna.",
  Czech:
    "Údaje z cestovního pasu jsou povinné. | Údaje podle cestovního pasu | Podle cestovního pasu | Cestovní pas není potřeba.",
  Danish:
    "Oplysninger fra dit kørekort er påkrævet. | Oplysninger som i dit kørekort | Som i dit kørekort | Kørekort er ikke nødvendigt.",
  Dutch:
    "De gegevens van uw paspoort zijn verplicht. | Gegevens zoals in uw paspoort | Zoals in uw paspoort | Een paspoort is niet nodig.",
  Estonian:
    "Isikutunnistuse andmed on kohustuslikud. | Andmed nagu isikutunnistusel | Nagu isikutunnistusel | Isikutunnistust ei ole vaja.",
  Finnish:
    "Henkilökortin tiedot ovat pakollisia. | Tiedot kuten henkilökortissa | Kuten henkilökortissa | Henkilökorttia ei tarvita.",
  French:
    "Les données du passeport sont obligatoires. | Données comme sur le passeport | Comme sur le passeport | Le passeport n'est pas nécessaire.",
  German:
    "Die Daten Ihres Reisepasses sind erforderlich. | Angaben wie im Reisepass | Wie im Reisepass | Ein Reisepass ist nicht erforderlich.",
  Greek:
    "Τα στοιχεία του διαβατηρίου είναι υποχρεωτικά. | Στοιχεία όπως στο διαβατήριο | Όπως στο διαβατήριο | Το διαβατήριο δεν απαιτείται.",
  Hebrew: "פרטי הדרכון הם חובה. | פרטים כמו בדרכון שלך דרכון | כפי שמופיע דרכון | דרכון לא נדרש.",
  Hindi:
    "पासपोर्ट का विवरण अनिवार्य है। | पासपोर्ट के अनुसार विवरण | पासपोर्ट के अनुसार | पासपोर्ट आवश्यक नहीं है।",
  Hungarian:
    "Az útlevél adatai kötelezőek. | Adatok az útlevél szerint | Az útlevél szerint | Útlevél nem szükséges.",
  Indonesian:
    "Data paspor Anda wajib ada. | Data sesuai paspor | Sesuai paspor | Paspor tidak diperlukan.",
  Italian:
    "I dati del passaporto sono obbligatori. | Dati come nel passaporto | Come nel passaporto | Il passaporto non è necessario.",
  Japanese:
    "パスポートの情報が必要です。 | パスポートの記載情報と同じ | パスポートと同じ | パスポートは不要です。",
  Korean: "여권 정보가 필요합니다. | 여권과 동일한 정보 | 여권과 동일 | 여권은 필요하지 않습니다.",
  Latvian:
    "Pases dati ir obligāti. | Dati kā personas apliecībā | Kā personas apliecībā | Personas apliecība nav nepieciešama.",
  Lithuanian:
    "Paso duomenys yra privalomi. | Duomenys kaip tapatybės kortelėje | Kaip tapatybės kortelėje | Tapatybės kortelė nereikalinga.",
  Malay:
    "Maklumat pasport anda diwajibkan. | Maklumat mengikut pasport | Mengikut pasport | Pasport tidak diperlukan.",
  Norwegian:
    "Opplysninger fra førerkortet er påkrevd. | Opplysninger som i førerkortet | Som i førerkortet | Førerkort er ikke nødvendig.",
  Persian: "اطلاعات گذرنامه الزامی است. | اطلاعات مطابق گذرنامه | مطابق گذرنامه | گذرنامه لازم نیست.",
  Polish:
    "Dane z paszportu są wymagane. | Dane zgodne z paszportem | Zgodnie z paszportem | Paszport nie jest wymagany.",
  Portuguese:
    "Os dados do passaporte são obrigatórios. | Dados conforme o passaporte | Conforme o passaporte | O passaporte não é necessário.",
  Romanian:
    "Datele din pașaport sunt obligatorii. | Date conform pașaportului | Conform pașaportului | Pașaportul nu este necesar.",
  Russian:
    "Данные паспорта обязательны. | Данные как в паспорте | Как в паспорте | Паспорт не требуется.",
  Serbian:
    "Подаци из пасоша су обавезни. | Подаци као у пасошу | Као у пасошу | Пасош није потребан.",
  Slovak:
    "Údaje z cestovného pasu sú povinné. | Údaje podľa cestovného pasu | Podľa cestovného pasu | Cestovný pas nie je potrebný.",
  Spanish:
    "Los datos del pasaporte son obligatorios. | Datos como en el pasaporte | Como en el pasaporte | El pasaporte no es necesario.",
  Swedish:
    "Uppgifter från ditt körkort krävs. | Uppgifter som i ditt körkort | Som i ditt körkort | Körkort behövs inte.",
  Thai: "ต้องใช้ข้อมูลหนังสือเดินทาง | ข้อมูลตามหนังสือเดินทาง | ตามหนังสือเดินทาง",
  Turkish:
    "Pasaport bilgileri zorunludur. | Pasaportta olduğu gibi bilgiler | Pasaportta olduğu gibi | Pasaport gerekli değildir.",
  Ukrainian:
    "Дані паспорта обов'язкові. | Дані як у паспорта | Як у паспорта | Паспорт не потрібен.",
  Urdu: "پاسپورٹ کی تفصیلات لازمی ہیں۔ | پاسپورٹ کے مطابق تفصیلات | پاسپورٹ کے مطابق | پاسپورٹ کی ضرورت نہیں۔",
  Vietnamese:
    "Thông tin hộ chiếu là bắt buộc. | Thông tin theo hộ chiếu | Theo hộ chiếu | Không cần hộ chiếu.",
};

void test("what such a line says is read in every language of the lists", () => {
  const languages = ["English", "Arabic", ...LANGUAGES.map(({ language }) => language)];
  assert.deepEqual(Object.keys(LINES).toSorted(), languages.toSorted());
  const missed = Object.entries(LINES).flatMap(([language, lines]) =>
    lines.split(" | ").flatMap((line, at) => {
      const found = held(line);
      const meant = at < 2 ? ALL : FEW;
      return found.join() === meant.join() ? [] : [`${language}: ${line} holds ${found.join()}`];
    }),
  );
  assert.deepEqual(missed, []);
});
