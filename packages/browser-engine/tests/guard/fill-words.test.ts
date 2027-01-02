// The words that only tell a person to fill a field in change nothing of what it asks: under an ID's
// heading "Enter the number" is the ID's own, as "Number" is, and "Enter the number of years" is not
// (ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../../src/elements.ts";
import { FILLS, RUN_FILLS } from "../../src/guard/fill-words.ts";
import { isPartOfId } from "../../src/guard/id-parts.ts";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { ASKS, RUN_ASKS } from "../../src/guard/mention-words.ts";
import { isPersonsField } from "../../src/guard/odd.ts";
import { partAtStart } from "../../src/list-captions.ts";
import { isUnpicked } from "../../src/unpicked.ts";

/** Whether the guard leaves a text box `name` under the title `head` to the person: always, or never. */
function isTheirs(name: string, head = "Passport"): boolean | undefined {
  const box = `textbox ${JSON.stringify(name)} [ref=e2]`;
  const [first, second] = [
    `- heading "${head}" [level=2] [ref=e1]\n- textbox "Surname" [ref=e3]\n- ${box}`,
    `- group "${head}" [ref=e1]:\n  - ${box}`,
  ].map((read) => {
    const seen = elementsOf(read).get("e2");
    assert.ok(seen, read);
    return isPersonsField({ ...seen, tag: "input" });
  });
  return first === second ? first : undefined;
}

// For each language its ID, three names that only ask for the ID's number, and two that ask for
// something else. In Azerbaijani the letter "ə" alone keeps a field with the person (Next 1200).
const LABELS: Readonly<Record<string, string>> = {
  Arabic:
    "جواز السفر | أدخل الرقم | يرجى كتابة رقمك | املأ الرقم هنا | أدخل عدد السنوات | أدخل رقم هاتفك",
  Azerbaijani:
    "Pasport | Nömrəni daxil edin | Zəhmət olmasa nömrənizi yazın | Nömrəni bura yazın | İl sayını yazın | Telefonunuzu yazın",
  Bengali:
    "পাসপোর্ট | নম্বর লিখুন | অনুগ্রহ করে আপনার নম্বর দিন | এখানে নম্বর পূরণ করুন | বছরের সংখ্যা লিখুন | আপনার ফোন নম্বর লিখুন",
  Bulgarian:
    "Паспорт | Въведете номера | Моля, напишете вашия номер | Попълнете номера тук | Въведете броя на годините | Въведете телефонния си номер",
  Chinese:
    "护照 | 请输入号码 | 请填写您的号码 | 在此填写号码 | 请输入工作年数 | 请输入您的电话号码",
  Croatian:
    "Putovnica | Unesite broj | Molimo napišite svoj broj | Ovdje upišite broj | Unesite broj djece | Unesite broj telefona",
  Czech:
    "Cestovní pas | Zadejte číslo | Napište prosím své číslo | Sem vyplňte číslo | Zadejte počet let | Zadejte telefonní číslo",
  Danish:
    "Pas | Indtast nummeret | Skriv venligst dit nummer | Udfyld nummeret her | Indtast antal år | Indtast dit telefonnummer",
  Dutch:
    "Paspoort | Vul het nummer in | Typ hier uw nummer | Gelieve het nummer in te vullen | Vul het aantal jaren in | Vul uw telefoonnummer in",
  Estonian:
    "Pass | Sisestage number | Palun kirjutage oma number | Täitke siia number | Sisestage aastate arv | Sisestage oma telefoninumber",
  Finnish:
    "Passi | Syötä numero | Kirjoita numerosi tähän | Ole hyvä ja täytä numero | Syötä vuosien määrä | Syötä puhelinnumerosi",
  French:
    "Passeport | Saisissez le numéro | Veuillez écrire votre numéro | Entrez ici le numéro | Saisissez le nombre d'années | Saisissez votre numéro de téléphone",
  German:
    "Reisepass | Geben Sie die Nummer ein | Bitte tragen Sie Ihre Nummer ein | Nummer hier eintragen | Geben Sie die Anzahl der Jahre ein | Geben Sie Ihre Telefonnummer ein",
  Greek:
    "Διαβατήριο | Εισάγετε τον αριθμό | Παρακαλώ γράψτε τον αριθμό σας | Συμπληρώστε εδώ τον αριθμό | Εισάγετε τον αριθμό των παιδιών | Εισάγετε τον αριθμό τηλεφώνου σας",
  Hebrew:
    "דרכון | הזינו את המספר | נא לכתוב את המספר שלך | מלאו כאן את המספר | הזינו את מספר השנים | הזינו את מספר הטלפון שלך",
  Hindi:
    "पासपोर्ट | नंबर दर्ज करें | कृपया अपना नंबर लिखें | यहाँ नंबर भरें | वर्षों की संख्या दर्ज करें | अपना फ़ोन नंबर दर्ज करें",
  Hungarian:
    "Útlevél | Adja meg a számot | Kérjük, írja be a számát | Ide írja a számot | Adja meg az évek számát | Adja meg a telefonszámát",
  Indonesian:
    "Paspor | Masukkan nomor | Silakan tulis nomor Anda | Isi nomor di sini | Masukkan jumlah tahun | Masukkan nomor telepon Anda",
  Italian:
    "Passaporto | Inserisci il numero | Per favore scrivi il tuo numero | Compila qui il numero | Inserisci il numero di anni | Inserisci il tuo numero di telefono",
  Japanese:
    "パスポート | 番号を入力してください | 番号をご記入ください | ここに番号を入力 | 経験年数を入力してください | 電話番号を入力してください",
  Korean:
    "여권 | 번호를 입력하세요 | 본인 번호를 작성해 주세요 | 여기에 번호를 입력 | 경력 연수를 입력하세요 | 전화번호를 입력하세요",
  Latvian:
    "Pase | Ievadiet numuru | Lūdzu, ierakstiet savu numuru | Šeit ievadiet numuru | Ievadiet bērnu skaitu | Ievadiet savu tālruņa numuru",
  Lithuanian:
    "Pasas | Įveskite numerį | Prašome parašyti savo numerį | Čia įrašykite numerį | Įveskite metų skaičių | Įveskite savo telefono numerį",
  Malay:
    "Pasport | Masukkan nombor | Sila tulis nombor anda | Isi nombor di sini | Masukkan bilangan tahun | Masukkan nombor telefon anda",
  Norwegian:
    "Pass | Skriv inn nummeret | Vennligst oppgi nummeret ditt | Fyll inn nummeret her | Skriv inn antall år | Skriv inn telefonnummeret ditt",
  Persian:
    "گذرنامه | شماره را وارد کنید | لطفا شماره خود را بنویسید | شماره را اینجا وارد کنید | تعداد سال‌ها را وارد کنید | شماره تلفن خود را وارد کنید",
  Polish:
    "Paszport | Wpisz numer | Proszę podać swój numer | Tutaj wpisz numer | Wpisz liczbę lat | Wpisz swój numer telefonu",
  Portuguese:
    "Passaporte | Digite o número | Por favor, escreva o seu número | Preencha aqui o número | Digite o número de anos | Digite o seu número de telefone",
  Romanian:
    "Pașaport | Introduceți numărul | Vă rugăm să scrieți numărul dumneavoastră | Completați aici numărul | Introduceți numărul de ani | Introduceți numărul de telefon",
  Russian:
    "Паспорт | Введите номер | Пожалуйста, напишите свой номер | Укажите здесь номер | Введите количество лет | Введите свой номер телефона",
  Serbian:
    "Пасош | Унесите број | Молимо напишите свој број | Овде упишите број | Унесите број деце | Унесите број телефона",
  Slovak:
    "Cestovný pas | Zadajte číslo | Napíšte prosím svoje číslo | Sem vyplňte číslo | Zadajte počet rokov | Zadajte telefónne číslo",
  Spanish:
    "Pasaporte | Introduzca el número | Por favor, escriba su número | Rellene aquí el número | Introduzca el número de años | Introduzca su número de teléfono",
  Swedish:
    "Pass | Ange numret | Skriv in ditt nummer här | Vänligen fyll i numret | Ange antal år | Ange ditt telefonnummer",
  Thai: "หนังสือเดินทาง | กรอกหมายเลข | กรุณาใส่หมายเลขของคุณ | พิมพ์หมายเลขที่นี่ | กรอกจำนวนปี | กรอกหมายเลขโทรศัพท์ของคุณ",
  Turkish:
    "Pasaport | Numarayı girin | Lütfen numaranızı yazın | Numarayı buraya giriniz | Yıl sayısını girin | Telefon numaranızı girin",
  Ukrainian:
    "Паспорт | Введіть номер | Будь ласка, напишіть свій номер | Вкажіть тут номер | Введіть кількість років | Введіть свій номер телефону",
  Urdu: "پاسپورٹ | نمبر درج کریں | براہ کرم اپنا نمبر لکھیں | یہاں نمبر درج کریں | سالوں کی تعداد درج کریں | اپنا فون نمبر درج کریں",
  Vietnamese:
    "Hộ chiếu | Nhập số | Vui lòng viết số của bạn | Điền số vào ô này | Nhập số con | Nhập số điện thoại của bạn",
};

void test("a number asked for in any words that only tell to fill it in is the ID's, in every language of the lists", () => {
  const languages = ["Arabic", ...LANGUAGES.map(({ language }) => language)];
  assert.deepEqual(Object.keys(LABELS).toSorted(), languages.toSorted());
  for (const [language, line] of Object.entries(LABELS)) {
    const [id = "", ...names] = line.split(" | ");
    for (const [at, name] of names.entries())
      assert.deepEqual([language, name, isTheirs(name, id)], [language, name, at < 3]);
  }
});

void test("the parts of an ID are asked for so in English too, and an ordinary field is the agent's in the same words", () => {
  for (const name of [
    "Enter the number",
    "Please write your number here",
    "Type in the number",
    "Fill out the number below",
    "Give us your number",
    "Number, please",
    "Enter the document number",
    "Write the permit no.",
    "Write the number (as printed)",
    "Write the date",
    "Fill in the date of issue",
    "Write the issuing authority here",
    "قم بإدخال الرقم",
    "اكتب تاريخ الإصدار هنا",
    "番号（記載のとおり）",
  ])
    assert.deepEqual([name, isTheirs(name)], [name, true]);
  for (const name of [
    "Enter the number of years",
    "Enter your phone number",
    "Write your house number",
    "Enter your employee number",
    "Enter the start date",
    "Enter your name",
    "Write your address here",
    "Write here",
    "Date out",
    "Viet Nam",
    "Việt Nam",
    "Việt\u00A0Nam",
    "Vie\u0323\u0302t  Nam",
    "اكتب عدد الأطفال هنا",
  ])
    assert.deepEqual([name, isTheirs(name)], [name, false]);
  // Under anything but an ID the first are the agent's as well.
  assert.equal(isTheirs("Enter the number", "Your last job"), false);
});

void test("a placeholder that asks for the number in a box a document names is the ID's", () => {
  const box = { role: "textbox", tag: "input" };
  for (const [name, placeholder, theirs] of [
    ["Passport", "Enter the number", true],
    ["Reisepass", "Nummer hier eintragen", true],
    ["Phone", "Enter the number", false],
    ["Enter the number", "Number of countries your passport lets you visit", false],
  ] as const)
    assert.equal(isPersonsField({ ...box, name, placeholder }), theirs, name);
});

void test("a word that only tells to fill a field in takes no part of an ID or of a date away", () => {
  const fills = [...FILLS, ...RUN_FILLS].flatMap(phrasesOf);
  assert.deepEqual(fills.filter(isPartOfId), []);
  const words = [
    ...[...ASKS, ...RUN_ASKS].flatMap(phrasesOf),
    ...LANGUAGES.flatMap(({ asking, and }) => [...phrasesOf(asking), ...phrasesOf(and)]),
  ];
  // Indonesian's "and" is a day in Croatian, and German's "an" a year in French.
  const both = [...new Set(words.filter(isPartOfId))];
  assert.ok(["dan", "an", "il", "দিন"].every((word) => both.includes(word)));
  for (const word of both)
    for (const head of ["Passport", "Date of birth"])
      for (const name of [word, `${word} (DD)`])
        assert.deepEqual([head, name, isTheirs(name, head)], [head, name, true]);
});

void test("a list's button that shows such a word as its answer still hides it", () => {
  for (const answer of ["State", "Complete", "Box"])
    assert.deepEqual(
      [answer, partAtStart(`Issued by ${answer}`), isUnpicked(`Issued by ${answer}`)],
      [answer, "Issued by", false],
    );
});
