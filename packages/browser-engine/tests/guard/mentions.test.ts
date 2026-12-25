// Words that mention an ID and head none of its parts: a job's title, a sentence, a line that says a
// name is as in a passport, and the Yes and No of a question (ARCHITECTURE §4.4). Made-up forms only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { onlyMentions } from "../../src/guard/mentions.ts";
import { block, drawn, field, heading, heldIn, label, title, yesNo } from "../read-lines.ts";
import { speedTest } from "./speed.ts";

/** What a form shows, its lines, and the names of the fields and choices only the person fills. */
const CASES: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  [
    "a job title that names an ID over the form",
    [title("Passport office clerk"), ...drawn("Street", "Number", "Date")],
    [],
  ],
  [
    "a job title in a heading of the second level that asks for an ID",
    [
      heading("Delivery Driver (driving licence required)"),
      field("First name"),
      field("Start date"),
      field("Year"),
      heading("Passport"),
      field("Year"),
    ],
    ["Year"],
  ],
  [
    "a page's title that is an ID's",
    [title("Your passport details"), field("Surname"), field("Number"), field("Date")],
    ["Number", "Date"],
  ],
  [
    "a hint that a name is as in the passport, then a house and a day",
    [
      field("First name"),
      label("As shown in your passport"),
      ...drawn("Street", "Number", "Day", "Month", "Year"),
    ],
    [],
  ],
  [
    "the same hint, then what only an ID has",
    [field("First name"), label("As shown in your passport"), field("Series"), field("Issued by")],
    ["Series", "Issued by"],
  ],
  [
    "a name as in the passport and what the passport says",
    [label("Name as in passport and its number"), field("Name"), field("Number")],
    ["Number"],
  ],
  [
    "the same with the word for and written on the next one",
    [label("الاسم كما في جواز السفر ورقمه"), field("الاسم"), field("رقم")],
    ["رقم"],
  ],
  [
    "a name as in one of two documents, then a house",
    [label("Name as in passport and visa"), field("Name"), ...drawn("Street", "Number")],
    [],
  ],
  [
    "one document that isn't needed and one that is",
    [label("Visa not required and passport required."), field("Number"), field("Date")],
    ["Number", "Date"],
  ],
  [
    "one document that is needed and one that isn't",
    [label("Passport required and visa not required."), field("Number")],
    ["Number"],
  ],
  [
    "one document that isn't needed and a yes to the other",
    [label("Visado no es necesario y pasaporte sí."), field("Número")],
    ["Número"],
  ],
  [
    "the same with a yes that is an and in another language",
    [label("Visum krävs inte och körkort ja."), field("Nummer")],
    ["Nummer"],
  ],
  [
    "a document to use beside one that isn't needed",
    [label("Visa not required and use passport."), field("Number")],
    ["Number"],
  ],
  [
    "two documents that aren't needed, each with its article",
    [label("El pasaporte y la visa no son necesarios."), ...drawn("Calle", "Número")],
    [],
  ],
  [
    "one document that is needed and one that isn't, with no space between words",
    [label("护照必须提交和签证不需要。"), field("号码")],
    ["号码"],
  ],
  ["the same with no word for and", [label("签证不需要护照需要。"), field("号码")], ["号码"]],
  [
    "something else that isn't needed and a document that is, with no space between words",
    [label("写真は不要ですがパスポートは必要です。"), field("番号")],
    ["番号"],
  ],
  [
    "two documents that aren't needed, with no space between words",
    [label("我们不需要您的护照和签证。"), ...drawn("地址", "号码")],
    [],
  ],
  [
    "the same in a language that says so at the end",
    [label("パスポートとビザは不要です。"), ...drawn("住所", "番号")],
    [],
  ],
  ["the same in Korean", [label("여권과 비자는 필요하지 않습니다."), ...drawn("주소", "번호")], []],
  [
    "a name as in the passport and a number, with no space between words",
    [field("氏名"), label("パスポートと同じ氏名と番号"), field("番号")],
    ["番号"],
  ],
  [
    "a name as in the passport and a part whose name has a space in Korean",
    [field("이름"), label("여권과 같은 이름과 발급 일자"), field("날짜")],
    ["날짜"],
  ],
  [
    "a request beside a denial that comes before what it denies",
    [label("We want your passport and we do not need your visa."), field("Number")],
    ["Number"],
  ],
  [
    "two documents that aren't needed, then a house",
    [label("Passport and visa not required."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "the same with the denial first",
    [label("We do not need your passport and visa."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "a denial and a sentence about something else",
    [label("We never ask for bank details and we reply soon."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "a sentence that names bank details, then a house",
    [field("Email"), label("We never ask for bank details."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "the same sentence in a language with no space between words",
    [field("メール"), label("パスポートの情報は不要です。"), ...drawn("住所", "番号")],
    [],
  ],
  [
    "a title in that language, which ends in the same mark",
    [field("メール"), label("パスポート。"), ...drawn("氏名", "番号")],
    ["番号"],
  ],
  [
    "a sentence that asks for the parts of an ID",
    [label("Please enter your passport details below."), field("Number"), field("Date")],
    ["Number", "Date"],
  ],
  [
    "a line over yes and no with no question mark, then a job",
    [label("Driving licence"), ...yesNo, field("Month"), field("Year")],
    [],
  ],
  [
    "an ID over an unlinked label that reads as no",
    [label("Passport"), label("No"), field(""), label("Date"), field("")],
    ["", ""],
  ],
  [
    "a yes in Portuguese that is a licence in Indonesian",
    [
      label("Tem carro?"),
      ...block("generic", ...block("generic", "- radio"), "- text: Sim"),
      ...block("generic", ...block("generic", "- radio"), "- text: Não"),
      field("Rua"),
      field("Número"),
    ],
    [],
  ],
  [
    "that licence over its number in Indonesian",
    [label("Punya mobil?"), '- radio "Ya"', '- radio "Tidak"', label("SIM"), field("Nomor")],
    ["Nomor"],
  ],
];

for (const [name, lines, held] of CASES)
  void test(`${name}: ${held.length === 0 ? "nothing is" : held.join(", ")} the person's`, () => {
    assert.deepEqual(heldIn(lines), held);
  });

/** Sentences that name a document, and whether they do no more than mention it. */
const SENTENCES: Readonly<Record<string, boolean>> = {
  "Visa not required and passport yes.": false,
  "Visum krävs inte och körkort ja.": false,
  "Visum krävs inte och körkort ja tack.": false,
  "Visum nicht erforderlich und Führerschein ja gern.": false,
  "Gültiger Führerschein ja Visum nicht erforderlich.": false,
  "Personalausweis nicht erforderlich und Pass ja gern.": false,
  "Körkort krävs inte och pass ja tack.": false,
  "Körkort krävs inte och din svenska BIC ja tack.": false,
  "Giltigt körkort ja visum krävs inte.": false,
  "Voimassa oleva passi ja visa not required.": false,
  "Visa not required ja ajokortti tarvitaan.": false,
  "Passia ja ajokorttia ei tarvita.": true,
  "Viisat ja passi ei ole vaja.": true,
  "El visado no es necesario y el pasaporte sí.": false,
  "Visa not required and use passport.": false,
  "Visa not required and your passport is.": false,
  "Photo not required and passport yes.": false,
  "Виза не нужна и паспорт да.": false,
  "التأشيرة غير مطلوبة وجواز السفر نعم.": false,
  "护照必填和签证不需要。": false,
  "签证不需要护照需要。": false,
  "不需要签证和护照必填。": false,
  "ビザは不要でパスポートは必要です。": false,
  "사진은 필요하지 않고 여권은 필요합니다.": false,
  パスポートと同じ氏名と番号: false,
  "姓名 与护照一致并填写号码": false,
  "여권과 같은 이름과 번호": false,
  "ชื่อ ตามหนังสือเดินทางและเลขที่": false,
  "여권과 같은 이름과 발급 일자": false,
  "여권과 같은 이름과 유효 기간": false,
  "여권에 기재된 유효 기간": false,
  "ชื่อ ตามหนังสือเดินทางและวันหมดอายุ": false,
  "ชื่อ ตามหนังสือเดินทางและหน่วยงานที่ออก": false,
  "不需要签证提交护照。": false,
  "必须携带 护照 和 签证不需要。": false,
  "必须提交护照和签证不需要。": false,
  "需要护照和签证不需要。": false,
  "签证不需要 护照号码。": false,
  "签证不需要提交护照。": false,
  "不需要签证 护照。": false,
  "ビザは不要です パスポート。": false,
  "ビザ不要パスポート。": false,
  "필수서류 여권 및 비자는 필요하지 않습니다.": false,
  "Your passport is required and 签证不需要。": false,
  "Your passport is required (签证不需要).": false,
  "签证不需要 and passport.": false,
  "Visum ist nicht erforderlich und noch ein Reisepass.": false,
  "ชื่อ ตามหนังสือเดินทางและหมดอายุ": false,
  "ชื่อ ตามหนังสือเดินทางและสถานที่ออก": false,
  "护照复印件必填签证不需要。": false,
  "签证不需要 和 护照必填。": false,
  "签证不需要 与 护照必填。": false,
  "ビザの提出は不要ですがパスポートの提出は必要です。": false,
  "此职位不需要签证需要护照。": false,
  "Vízum není potřeba a cestovní pas ano.": false,
  "Viza nije potrebna i pasoš da.": false,
  "El pasaporte y la visa no son necesarios.": true,
  "Der Reisepass ist nicht erforderlich.": true,
  "Паспорт и виза не нужны.": true,
  "جواز السفر غير مطلوب.": true,
  "我们不需要您的护照和签证。": true,
  "パスポートとビザは不要です。": true,
  "パスポートの情報は不要です。": true,
  "여권과 비자는 필요하지 않습니다.": true,
  "不需要护照复印件。": true,
  "护照和签证都不需要提交。": true,
  "我们不需要提交护照。": true,
  "照片不需要，护照也不需要。": true,
  "当社ではパスポートの情報は不要です。": true,
  "運転免許証は不要です。": true,
  "身分証明書は不要です。": true,
  "パスポートのコピーは不要です。": true,
  "여권 사본은 필요하지 않습니다.": true,
  "パスポートの提出は不要です。": true,
  "응모 시 여권 제출은 필요하지 않습니다.": false,
  "여권 제출은 필요하지 않습니다.": true,
  "现阶段不需要护照。": true,
  "此职位不需要驾照。": true,
  "応募にパスポートは必要ありません。": true,
  "在留カードは必要ありません。": true,
  "운전면허증은 필요하지 않습니다.": true,
  "Δεν ζητάμε στοιχεία του διαβατηρίου και της ταυτότητας.": true,
  "हम पासपोर्ट और आधार कार्ड नहीं मांगते।": true,
  "영문 이름 (여권과 동일)": true,
  パスポートと同じ氏名: true,
  "姓名 与护照一致": true,
  "여권과 같은 이름": true,
  "ชื่อ ตามที่ปรากฏในหนังสือเดินทาง": true,
  "ชื่อ ตามหนังสือเดินทาง": true,
};

void test("a sentence only mentions a document when it asks for none it names", () => {
  const read = Object.keys(SENTENCES).map((words) => [words, onlyMentions(words)]);
  assert.deepEqual(Object.fromEntries(read), SENTENCES);
});

speedTest("a long paragraph that names a licence is read in time", 10, () => {
  const text = "運転免許証をお持ちの方は歓迎します。応募の条件は募集要項に記載しています。";
  assert.equal(onlyMentions(text.repeat(40)), false);
});
