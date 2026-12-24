// A label that mixes Latin letters with Japanese, Chinese, Korean or Hindi ones, or holds the
// joiner Persian and Hindi write inside words, is the agent's when it asks for an ordinary thing
// (the owner's answer of 2026-12-23), so the guard reads its private words. Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decideAct } from "../../src/guard/act.ts";
import { namesSending } from "../../src/guard/sends.ts";
import { alsoSends } from "../../src/guard/files.ts";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { holdsOdd, isPersonsField } from "../../src/guard/odd.ts";
import { waysOf } from "../../src/guard/readings.ts";
import { isNumberName, isShortName, namesADocument } from "../../src/guard/sensitive.ts";
import { fewestMs, speedTest, within } from "./speed.ts";

const MIXED = ["Japanese", "Chinese", "Korean", "Hindi"];
/** The labels of `labels` the guard leaves to the agent. */
const agents = (labels: readonly string[]) => labels.filter((name) => !isPersonsField({ name }));

/** Each label with what it says in English, so a reader can check it. */
const theirs = (labels: Readonly<Record<string, string>>): void => {
  assert.deepEqual(agents(Object.keys(labels)), []);
};
const field = (name: string, ...groups: string[]) => isPersonsField({ name, groups });
const ordinary = (labels: Readonly<Record<string, string>>): void => {
  assert.deepEqual(agents(Object.keys(labels)), Object.keys(labels));
};

void test("an ordinary label that mixes Latin letters with Japanese, Chinese, Korean or Hindi ones is the agent's", () => {
  ordinary({
    Eメール: "email",
    YYYY年MM月DD日: "a date's form",
    Tシャツのサイズ: "shirt size",
    SNSのURL: "address of a social page",
    GitHubアカウント: "GitHub account",
    TOEICスコア: "TOEIC score",
    Uターン希望: "wants to move back home",
    IT業界の経験: "experience in IT",
    QQ邮箱: "QQ mail",
    LinkedIn链接: "LinkedIn link",
    E메일: "email",
    LinkedIn프로필: "LinkedIn profile",
    IT경력: "experience in IT",
    LinkedInप्रोफ़ाइल: "LinkedIn profile",
    Emailपता: "email address",
    PINकोड: "postal code",
    会員No: "member number",
    社員番号ID: "staff number",
  });
});

void test("an ordinary label with a joiner between two letters of Persian, Urdu or Hindi is the agent's", () => {
  ordinary({
    "نام\u200Cخانوادگی": "family name",
    "مهارت\u200Cها": "skills",
    "چرا می\u200Cخواهید با ما کار کنید؟": "why do you want to work with us",
    "رشته\u200Cی تحصیلی": "field of study",
    "शिक्\u200Dषा": "education",
    "वक्\u200Cत": "time",
    "कार्\u200Dय अनुभव": "work experience",
  });
});

void test("a password, a code, a card, a bank account, an ID number and a birthday in a mixed Japanese label are the person's", () => {
  theirs({
    Loginパスワード: "password",
    PINコード: "PIN code",
    OTP認証コード: "one-time code",
    Webサイトのパスワード: "the website's password",
    カードNo: "card number",
    "カードNo.": "card number",
    Card番号: "card number",
    クレジットCard: "credit card",
    Bank口座: "bank account",
    口座No: "account number",
    口座Number: "account number",
    銀行Account: "bank account",
    IBANコード: "IBAN",
    Passport番号: "passport number",
    PassportのNo: "passport number",
    Passportの番号: "passport number",
    パスポートNo: "passport number",
    パスポートNumber: "passport number",
    IDカード番号: "ID card number",
    マイナンバーNo: "My Number",
    Birth生年月日: "date of birth",
    生年月日YYYY年MM月DD日: "date of birth",
    DOB生年: "date of birth",
  });
});

void test("the same in a mixed Chinese, Korean or Hindi label are the person's", () => {
  theirs({
    登录Password: "password",
    银行Account: "bank account",
    银行卡No: "bank card number",
    身份证No: "ID card number",
    身份证Number: "ID card number",
    护照No: "passport number",
    Passport号码: "passport number",
    出生日期DD: "date of birth",
    로그인Password: "password",
    PIN번호: "PIN",
    카드No: "card number",
    계좌No: "account number",
    은행Account: "bank account",
    여권No: "passport number",
    Passport번호: "passport number",
    생년월일YYYY: "date of birth",
    लॉगिनPassword: "password",
    पासवर्डPassword: "password",
    कार्डNumber: "card number",
    Cardनंबर: "card number",
    बैंकAccount: "bank account",
    खाताNo: "account number",
    आधारNumber: "Aadhaar number",
    आधारNo: "Aadhaar number",
    पैनNumber: "tax number",
    ATMपिन: "PIN",
    "Drivingलाइसेंस नंबर": "driving licence number",
    Bank名: "bank's name",
    "My Number番号": "My Number",
    年金No: "pension number",
    年金Number: "pension number",
    運転免許No: "driving licence number",
    社保No: "social insurance number",
    주민등록No: "resident number",
    주민No: "resident number",
    여권Number: "passport number",
    運転免許証ID: "driving licence",
    Aadhaarनंबर: "Aadhaar number",
    पासपोर्टNo: "passport number",
    Passportनंबर: "passport number",
    जन्मतिथिDOB: "date of birth",
    जन्मतिथिDate: "date of birth",
  });
});

void test("the same private words are the person's with a joiner in or between them", () => {
  theirs({
    "رمز\u200Cعبور": "password",
    "رمز\u200Cورود": "password",
    "گذر\u200Cواژه": "password",
    "کلمه\u200Cی عبور": "password",
    "شماره\u200Cکارت": "card number",
    "شم\u200Cاره\u200Cکارت": "card number",
    "شماره\u200Cی کارت": "card number",
    "کارت\u200Cهای بانکی": "bank cards",
    "شماره\u200Cحساب": "account number",
    "شماره\u200Cی حساب": "account number",
    "حساب\u200Cبانکی": "bank account",
    "نام\u200Cبانک": "bank's name",
    "کد\u200Cملی": "national number",
    "شماره\u200Cملی": "national number",
    "شماره\u200Cشناس\u200Cنامه": "birth certificate's number",
    "شماره\u200Cی\u200Cشناس\u200Cنامه": "birth certificate's number",
    "شماره\u200Cگذر\u200Cنامه": "passport number",
    "تاریخ\u200Cتولد": "date of birth",
    "تا\u200Cریخ تو\u200Cلد": "date of birth",
    "पास\u200Cवर्ड": "password",
    "पास\u200Dवर्ड": "password",
    "कार्\u200Dड नंबर": "card number",
    "कार्ड\u200Cनंबर": "card number",
    "बैंक\u200Cखाता": "bank account",
    "क्\u200Dरेडिट\u200Cकार्\u200Dड": "credit card",
    "आ\u200Dधार नंबर": "Aadhaar number",
    "आधार\u200Cनंबर": "Aadhaar number",
    "जन्म\u200Cतिथि": "date of birth",
    "जन्\u200Dम तिथि": "date of birth",
    // Arabic's own words, as a page may put the joiner in them too.
    "رقم\u200Cالهوية": "ID number",
    "كلمة\u200Cالمرور": "password",
    "كلمة المر\u200Cور": "password",
    "تاريخ\u200Cالميلاد": "date of birth",
  });
});

void test("a joiner is odd beside a Latin letter, a digit, a mark that follows it, a space, another joiner or another script's letter", () => {
  const names = [
    "Pass\u200Dword",
    "Pass\u200Cword",
    "E\u200Dメール",
    "メ\u200Dール",
    "이\u200D메일",
    "نام\u200C خانوادگی",
    "\u200Cنام",
    "نام\u200C",
    "نام\u200C\u200Cخانوادگی",
    "نام\u200C\u064Eخانوادگی",
    "نام\u200C5",
    "نام\u200Cname",
    "वक्\u200C",
    "वक\u200C्त",
    "वक्त\u200Cनام",
    "Пас\u200Cпорт",
    // No word carries so many.
    "ن\u200Cا\u200Cم\u200Cه\u200Cا",
  ];
  assert.deepEqual(agents(names), []);
});

void test("every other unseen character or mark of direction stays odd in these scripts", () => {
  const unseen = ["\u200B", "\u200E", "\u200F", "\u202E", "\u2060", "\u2067", "\u00AD", "\uFEFF"];
  const words = ["نام#خانوادگی", "शि#क्षा", "メ#ール", "메#일", "姓#名", "E#メール"];
  const names = unseen.flatMap((char) => words.map((word) => word.replace("#", char)));
  assert.equal(names.length, 48);
  assert.deepEqual(agents(names), []);
});

void test("a letter that looks Latin is odd where it stands alone beside a Latin letter", () => {
  const names = [
    "Passwロrd",
    "Passw口rd",
    "Passw\u{2F1D}rd",
    "Passwﾛrd",
    "工BAN",
    "丨BAN",
    "ㅣBAN",
    "Passㅇwㅇrd",
    "PASSPORㄒ",
    "尸assport",
    "Passwロ\u0301rd",
    "Passwローrd",
    "C\u{20089}rd",
    "ठTP",
    "ठ\u0301TP",
    "Pasनsword",
    "Bank naमe",
  ];
  assert.deepEqual(agents(names), []);
  // The same letters inside a word of their own script are not.
  ordinary({
    Aロット: "lot A",
    IT工事の経験: "experience in IT work",
    PC入力の速さ: "typing speed",
  });
});

void test("any one letter beside Latin ones is odd where no form writes it, and so are two between them", () => {
  const names = [
    "P卂SSPORT number",
    // One plain word beside it makes the letter drawn as an A no plainer.
    "P卂SSのNo",
    "EメールP卂SS",
    "のURL",
    "B卂NK",
    "PASSWO尺D",
    "PASSWOR刀",
    "日ANK",
    "PASSPORT NUM日ER",
    "名ANK",
    "BAN各",
    "Pa亏sword",
    "Pa亏亏word",
    "Pa卂丂丂word",
    "Passw므rd",
    "P마ssport",
  ];
  assert.deepEqual(agents(names), []);
  theirs({
    Passwのrd: "password",
    "Passpのrt number": "passport number",
    カードNの: "card number",
  });
});

void test("one letter where forms write one is not odd", () => {
  ordinary({
    YYYY年MM月DD日: "a date's form",
    YYYY년MM월DD일: "a date's form",
    "3年IT経験": "three years of IT",
    "Office 11とWord": "Office 11 and Word",
    会社URLを: "the company's address",
    NameとEmail: "name and email",
    TOEIC及びIELTS: "TOEIC and IELTS",
    TicketからLogまで: "from ticket to log",
    School名: "school's name",
    各URL: "each address",
    Email은: "email",
    "LinkedIn이 있나요?": "do you have a LinkedIn",
    "Excelは Wordより": "Excel than Word",
    GitHub와LinkedIn: "GitHub and LinkedIn",
    Webメモ: "web memo",
    APIキー: "API key",
  });
});

void test("Cyrillic or Greek letters beside Latin, Japanese or Hindi ones, and three scripts in a word, stay odd", () => {
  const names = [
    "Eмейл",
    "Еメール",
    "αメール",
    "Emailपताメール",
    "メールपता",
    "ایمیلメール",
    "Emailایمیلメール",
    "Eเมล",
  ];
  assert.deepEqual(agents(names), []);
});

void test("a private word of one language beside a number's word of another is the person's with a space too, or in a group", () => {
  theirs({ "Passport 番号": "passport number", "Bank 계좌": "bank account" });
  assert.equal(field("番号", "Passport情報"), true);
  assert.equal(field("No", "शिक्\u200Dषा"), false);
  assert.equal(field("شماره", "گذر\u200Cنامه"), true);
  assert.equal(field("Email", "کارت\u200Cبانکی"), true);
  assert.equal(isPersonsField({ name: "", placeholder: "カードNo" }), true);
  assert.equal(isPersonsField({ name: "", placeholder: "Eメール" }), false);
  assert.equal(isPersonsField({ name: "خانه", beside: "شماره\u200Cکارت" }), true);
});

void test("the short names, numbers and documents a question is read by are found in such words", () => {
  assert.equal(isNumberName("شما\u200Cره"), true);
  assert.equal(isShortName("شما\u200Cره"), true);
  assert.equal(namesADocument("گذر\u200Cنامه"), true);
  assert.equal(namesADocument("Passport情報"), true);
  assert.equal(isShortName("مهارت\u200Cها"), false);
});

/** The CPU milliseconds it takes to look for an odd character in `length` letters of `part`. */
const oddMs = (part: string, length: number) => {
  const text = part.repeat(length / part.length);
  return fewestMs(() => holdsOdd(text), part);
};

speedTest("a very long word or a name of many joiners and scripts is read in time", 20, () => {
  const long = [
    "ن".repeat(100_000),
    `${"ن".repeat(100_000)}\u200Cا`,
    "मE".repeat(20_000),
    "ロP".repeat(20_000),
    "メ".repeat(100_000),
  ];
  for (const text of long) holdsOdd(text);
  // Every part of these is one that forms write, so each is read to its end.
  for (const part of ["Eメール", "MM月", "Noの"])
    within(oddMs(part, 40_000), 4 * oddMs(part, 10_000), 20, part);
  const names = [
    "مهارت\u200Cهای نرم\u200Cافزاری ".repeat(40),
    "TicketのLogを読むSkill、".repeat(40),
    "Ticketकी रिपोर्ट ".repeat(50),
  ];
  assert.deepEqual(agents(names), names);
});

void test("every word for a number in these languages asks for one beside Passport, Card or Account", () => {
  const numbers = LANGUAGES.filter(({ language }) => MIXED.includes(language)).flatMap(
    ({ numbers: words }) => phrasesOf(words).filter((word) => word !== "nr"),
  );
  assert.ok(numbers.length > 10);
  const names = [...numbers, "编码", "編碼", "番", "호", "क्र"].flatMap((number) =>
    ["Passport", "Card", "Account"].flatMap((of) => [`${of}${number}`, `${of} ${number}`]),
  );
  assert.deepEqual(agents(names), []);
  ordinary({ Card선호: "card preference", Accountनंदन: "a made-up name", Card番組: "card show" });
});

void test("two words with joiners are each read both ways, whichever way the other needs", () => {
  theirs({
    "شماره\u200Cسریال گذر\u200Cنامه": "passport's serial number",
    "گذر\u200Cنامه شماره\u200Cسریال": "passport's serial number",
    "شماره\u200Cسریال جدید\u200Cترین گذر\u200Cنامه": "the newest passport's serial number",
    "نام\u200Cخانوادگی و شماره\u200Cسریال گذر\u200Cنامه": "surname, passport's serial number",
  });
});

const pair = (name: string, placeholder: string) => isPersonsField({ name, placeholder });
void test("a name and a placeholder that each read two ways are read in every pair", () => {
  assert.equal(pair("گذر\u200Cنامه", "شماره\u200Cسریال"), true);
  assert.equal(pair("شماره\u200Cسریال", "گذر\u200Cنامه"), true);
  assert.equal(pair("نام\u200Cخانوادگی", "نام\u200Cشما"), false);
});

void test("words with no joiner that stay in one script are read once, as the page wrote them", () => {
  for (const name of ["First name", "الاسم الأول", "氏名", "नाम", "Имя"])
    assert.deepEqual(waysOf(name), [name]);
});

void test("a control that sends is known by such a name", () => {
  for (const name of ["Submit申請", "申請Submit", "जमाSubmit", "ار\u200Cسال", "ارسال\u200Cدرخواست"])
    assert.equal(namesSending(name, "button"), true, name);
  assert.equal(alsoSends("CVを選んでSubmit"), true);
  assert.equal(namesSending("Eメール", "button"), false);
});

void test("a button with a mixed name or a joiner in it is no step of the agent's, as before", () => {
  const page = "https://jobs.example/apply";
  const press = (name: string) =>
    decideAct(
      { kind: "click", ref: "e1" },
      { role: "button", name, tag: "button", type: "button", inForm: true },
      {
        playbook: undefined,
        page,
        confirmedSites: ["https://jobs.example"],
        applicationFolder: "/tmp/made-up",
      },
    );
  assert.equal(press("次へ").verdict, "allow");
  assert.equal(press("بعدی").verdict, "allow");
  for (const name of ["次へNext", "次へSubmit", "مرحله\u200Cبعد", "बाद में Nextआगे"])
    assert.notEqual(press(name).verdict, "allow", name);
  assert.equal(holdsOdd("次へNext"), false);
});
