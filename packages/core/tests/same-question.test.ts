// When two forms ask the same question, so that one answer can go to both (DESIGN.md, Your turn). A
// wrong yes puts an answer in a form it was not meant for, so whatever is in doubt is two questions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { namesOfJobs } from "../src/own-question.ts";
import { questionKey } from "../src/same-question.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOBS = [
  { company: "Kestrel Maps", role: "Map Designer", location: "Tromsø" },
  { company: "شركة النورس", role: "مرشد الميناء", location: null },
  { company: "東海茶", role: null, location: null },
];
const key = (question: string, more: Partial<Parameters<typeof questionKey>[0]> = {}) =>
  questionKey({ question, language: "en", ...more }, namesOfJobs(JOBS));

const joins = (one: string, other: string, language = "en") => {
  const first = key(one, { language });
  assert.ok(first !== undefined, one);
  assert.equal(key(other, { language }), first, `${one} | ${other}`);
};

void test("spaces, case, marks and the form's own star or required make no other question", () => {
  const plain = "What is your notice period?";
  for (const other of [
    "What is your notice period",
    "  what is   your\nnotice period ?",
    "WHAT IS YOUR NOTICE PERIOD?",
    "What is your notice period? *",
    "* What is your notice period?",
    "What is your notice period? (required)",
    "What is your notice period?* Required",
    "What is your notice period – mandatory",
    "(Required) What is your notice period?",
    "“What is your notice period?”",
    "What is your notice\u200b period:",
  ])
    joins(plain, other);
  joins("ما هي فترة الإشعار لديك؟", "ما هي فترة الإشعار لديك (مطلوب)", "ar");
  joins("ما هي فترة الإشعار؟", "مَا هِيَ فترة الإشعار ؟ *", "ar");
  joins(
    "Wie lang ist Ihre Kündigungsfrist?",
    "Wie lang ist Ihre Kündigungsfrist? (Pflichtfeld)",
    "de",
  );
  joins("Quel est votre préavis ?", "Quel est votre préavis (obligatoire)", "fr");
  joins("希望年収を教えてください。", "希望年収を教えてください【必須】", "ja");
});

void test("different quantities and Roman numerals keep forms separate across width variants", () => {
  for (const [one, other] of [
    ["10²", "102"],
    ["h₂", "h2"],
    ["ⅳ", "iv"],
  ] as const) {
    const quantity = (text: string) => key("Which area?", { options: [`${text} hectares`] });
    assert.notEqual(quantity(one), quantity(other));
    assert.notEqual(key(`Have you worked with ${one}?`), key(`Have you worked with ${other}?`));
  }
  joins("How many ｄａｙｓ?", "How many days?");
  // A small number sign, and an Arabic letter in the form that a PDF gives it.
  joins("Years of experience with C\ufe5f?", "Years of experience with C#?");
  joins("هل لديك رخصة قيادة أم \ufefb؟", "هل لديك رخصة قيادة أم لا؟");
  assert.equal(key("Choose", { options: ["ﾊﾞｽ"] }), key("Choose", { options: ["バス"] }));
});

void test("other words, signs that count, fields, choices and languages are other questions", () => {
  const plain = key("What is your notice period?");
  assert.notEqual(key("What is your current notice period?"), plain);
  assert.notEqual(
    key("How many years of C++ do you have?"),
    key("How many years of C# do you have?"),
  );
  joins("Is a car required?", "is a car  required");
  assert.notEqual(key("Is a car required?"), key("Is a car?"));
  joins("Do you have 1.5 years of it?", "Do you have 1.5 years of it? *");
  const years = ["1.5", "1-5", "1,5", "15", "1 5"].map((of) =>
    key(`Do you have ${of} years of it?`),
  );
  assert.ok(years.every((of) => of !== undefined));
  assert.equal(new Set(years).size, years.length);
  assert.notEqual(
    key("¿Cuántos años tiene de estudios?", { language: "es" }),
    key("¿Cuántos anos tiene de estudios?", { language: "es" }),
  );
  const choices = (...options: string[]) => key("What is your notice period?", { options });
  assert.notEqual(choices("One month", "Two months"), plain);
  assert.ok(choices("One month", "Two months") !== undefined);
  assert.equal(choices("One month", "Two months"), choices("two  months", "One month"));
  assert.notEqual(choices("One month", "Two months"), choices("One month", "Three months"));
  assert.notEqual(choices("1 year", "2 years"), choices("<1 year", "2 years"));
  assert.notEqual(key("Status?", { language: "de" }), key("Status?", { language: "en" }));
  assert.ok(key("Status?", { language: "en-GB" }) !== undefined);
  assert.equal(key("Status?", { language: "en-GB" }), key("Status?", { language: "en-US" }));
});

void test("a question of a form that says so, or that only a yes or a no answers, stands alone", () => {
  assert.equal(key("What is your notice period?", { saveable: false }), undefined);
  assert.equal(key("What is your notice period?", { yesNo: true }), undefined);
});

void test("a question stands alone by one of its choices, whatever its words are", () => {
  for (const [question, ...options] of [
    ["Status?", "Citizen", "Requires sponsorship"],
    ["Please select", "Male", "Female", "Other"],
    ["Pick one", "Oslo", "Other"],
    ["Pick one", "Norway", "Other"],
    ["Pick one", "Kestrel Maps", "Other"],
    ["اختر", "ذكر", "أنثى"],
    ["Bitte wählen", "männlich", "weiblich"],
  ] as const) {
    assert.ok(key(question) !== undefined, question);
    assert.equal(key(question, { options }), undefined, options.join());
  }
  for (const options of [
    ["Yes", "No"],
    ["Less than 1 Year", "1-3 Years"],
    ["Full-time", "Part-time"],
  ])
    assert.ok(key("Pick one", { options }) !== undefined, options.join());
});

void test("a language ApplyCalm has no words for joins nothing", () => {
  for (const language of [null, "und", "eu", "ka"])
    assert.equal(key("What is your notice period?", { language }), undefined, String(language));
});

const TOGETHER: Readonly<Record<string, readonly string[]>> = {
  en: [
    "What are your salary expectations?",
    "Expected Salary",
    "Notice Period",
    "NOTICE PERIOD",
    "How many years of experience do you have with spreadsheets?",
    "What is your level of English?",
    "May someone contact your references?",
    "Do you have a driver's license?",
    "When can you start?",
    "Please upload a link to your portfolio or CV",
    "What is your desired salary?",
    "What are your salary expectations per year?",
    "Desired Salary (EUR)",
    "When is the earliest date you can start?",
    "Earliest Start Date",
    "How long is your notice period?",
    "What is your highest level of education?",
    "Years of Experience",
    "Total years of work experience",
    "LinkedIn profile",
    "Portfolio link",
    "What languages do you speak?",
    "Do you have experience managing people?",
    "Preferred name",
    "Can you work full time?",
    "Are you willing to travel?",
    "Can you work nights and weekends?",
    "Do you have a driver's licence and a car?",
    "How many hours per week can you work?",
    "Tell someone about your biggest achievement.",
    "What are your strengths?",
  ],
  de: [
    "Wie hoch ist Ihre Gehaltsvorstellung?",
    "Ab wann sind Sie verfügbar?",
    "Gehaltsvorstellung",
    "Wie lange ist Ihre Kündigungsfrist?",
    "Was ist Ihr frühestmöglicher Eintrittstermin?",
    "Frühestmögliches Eintrittsdatum",
    "Gehaltsvorstellung (brutto/Jahr)",
    "Haben Sie einen Führerschein?",
    "Wie viele Jahre Berufserfahrung haben Sie?",
    "Welche Sprachen sprechen Sie?",
    "Sind Sie bereit zu reisen?",
    "Höchster Bildungsabschluss",
  ],
  fr: [
    "Quelles sont vos prétentions salariales ?",
    "Combien d'années d'expérience avez-vous ?",
    "Quelle est votre durée de préavis ?",
    "Quand pouvez-vous commencer ?",
    "Avez-vous le permis de conduire ?",
    "Quel est votre niveau d'anglais ?",
    "Quelles langues parlez-vous ?",
    "Date de disponibilité",
    "Prétentions salariales",
  ],
  es: [
    "¿Cuáles son sus expectativas salariales?",
    "¿Cuándo puede empezar?",
    "¿Cuál es su disponibilidad?",
    "¿Cuántos años de experiencia tiene?",
    "¿Tiene carné de conducir?",
    "Pretensiones salariales",
    "¿Qué idiomas habla?",
  ],
  pt: [
    "Qual é a sua pretensão salarial?",
    "Quantos anos de experiência você tem?",
    "Qual é o seu aviso prévio?",
    "Quando pode começar?",
    "Qual é o seu nível de inglês?",
    "Possui carta de condução?",
    "Pretensão salarial",
  ],
  it: [
    "Qual è la Sua aspettativa salariale?",
    "Quando può iniziare?",
    "Qual è il suo preavviso?",
    "Quanti anni di esperienza ha?",
    "Ha la patente di guida?",
    "Retribuzione desiderata",
  ],
  nl: [
    "Wat is uw opzegtermijn?",
    "Wat is uw salarisindicatie?",
    "Wanneer kunt u beginnen?",
    "Hoeveel jaar ervaring heeft u?",
    "Heeft u een rijbewijs?",
  ],
  pl: [
    "Jakie są Pana/Pani oczekiwania finansowe?",
    "Jaki jest Twój okres wypowiedzenia?",
    "Oczekiwania finansowe",
    "Ile lat doświadczenia Pan posiada?",
    "Od kiedy może Pan rozpocząć pracę?",
    "Czy posiada Pani prawo jazdy?",
  ],
  ru: [
    "Каковы Ваши зарплатные ожидания?",
    "Какой у Вас опыт работы?",
    "Когда Вы можете приступить к работе?",
    "Есть ли у вас водительские права?",
    "Желаемая зарплата",
  ],
  uk: ["Який у вас досвід роботи?", "Бажана зарплата", "Коли ви можете почати?"],
  tr: [
    "Maaş beklentiniz nedir?",
    "İhbar süreniz ne kadar?",
    "Kaç yıl deneyiminiz var?",
    "Ne zaman başlayabilirsiniz?",
    "Sürücü belgeniz var mı?",
  ],
  ar: [
    "ما هو الراتب المتوقع؟",
    "كم سنة من الخبرة لديك؟",
    "متى يمكنك البدء؟",
    "ما هي اللغات التي تتحدثها؟",
    "كم راتبك الحالي؟",
    "ما هو مستوى لغتك الإنجليزية؟",
    "هل لديك رخصة قيادة؟",
    "ما هي أعلى شهادة حصلت عليها؟",
    "الراتب المتوقع",
    "سنوات الخبرة",
  ],
  ja: [
    "希望年収を教えてください。",
    "いつから働けますか？",
    "英語のレベルを教えてください。",
    "運転免許はありますか？",
    "現在の年収",
    "経験年数",
  ],
  zh: [
    "您的期望薪资是多少？",
    "您什么时候可以到岗？",
    "您有几年工作经验？",
    "您的英语水平如何？",
    "目前薪资",
  ],
  ko: [
    "희망 연봉은 얼마입니까?",
    "언제부터 근무 가능하십니까?",
    "경력이 몇 년입니까?",
    "영어 수준은 어떻습니까?",
    "현재 연봉",
  ],
  hi: [
    "आपकी अपेक्षित वेतन क्या है?",
    "आपका नोटिस पीरियड क्या है?",
    "आपके पास कितने वर्षों का अनुभव है?",
    "आप कब शुरू कर सकते हैं?",
  ],
  sv: [
    "Vad har du för löneanspråk?",
    "När kan du börja?",
    "Hur lång uppsägningstid har du?",
    "Har du körkort?",
  ],
  no: ["Når kan du begynne?", "Hva er din oppsigelsestid?"],
  da: ["Hvornår kan du starte?", "Hvad er dit opsigelsesvarsel?"],
  fi: [
    "Mikä on palkkatoiveesi?",
    "Milloin voit aloittaa?",
    "Kuinka monta vuotta kokemusta sinulla on?",
  ],
  cs: ["Jaká je Vaše výpovědní lhůta?", "Kdy můžete nastoupit?", "Platové očekávání"],
  sk: ["Kedy môžete nastúpiť?"],
  hu: ["Mennyi a felmondási ideje?", "Mikor tud kezdeni?"],
  ro: ["Când puteți începe?", "Care este perioada de preaviz?"],
  el: ["Ποιες είναι οι μισθολογικές σας απαιτήσεις;", "Πότε μπορείτε να ξεκινήσετε;"],
  he: ["מהן ציפיות השכר שלך?", "מתי תוכל להתחיל?", "כמה שנות ניסיון יש לך?"],
  fa: [
    "حقوق مورد انتظار شما چقدر است؟",
    "چند سال سابقه کار دارید؟",
    "چه زمانی می‌توانید شروع کنید؟",
  ],
  ur: ["آپ کب شروع کر سکتے ہیں؟"],
  vi: ["Mức lương mong muốn của bạn là bao nhiêu?", "Khi nào bạn có thể bắt đầu?"],
  id: ["Berapa gaji yang Anda harapkan?", "Kapan Anda bisa mulai?"],
  ms: ["Bila anda boleh mula?"],
  th: ["คุณสามารถเริ่มงานได้เมื่อไหร่", "เงินเดือนที่คาดหวัง"],
  bg: ["Кога можете да започнете?"],
  sr: ["Kada možete da počnete?", "Када можете да почнете?"],
  hr: ["Kada možete početi?"],
  lt: ["Kada galite pradėti?"],
  lv: ["Kad varat sākt?"],
  et: ["Millal saate alustada?"],
  az: ["Nə vaxt başlaya bilərsiniz?"],
  bn: ["আপনি কবে শুরু করতে পারবেন?"],
};

void test("a question any form can ask joins, in each language and way of writing", () => {
  for (const [language, questions] of Object.entries(TOGETHER))
    for (const question of questions)
      assert.ok(key(question, { language }) !== undefined, `${language}: ${question}`);
});

// The subjects have a test of their own in every language (own-question.test.ts).
const ALONE: Readonly<Record<string, readonly string[]>> = {
  en: [
    "Do you require visa sponsorship?",
    "Will you now or in the future require sponsorship for a work visa?",
    "Do you have a valid work permit?",
    "Why do you want to work at Kestrel?",
    "Why do you want to work here?",
    "Why do you want to join us?",
    "What interests you about this role?",
    "Are you willing to move to Oslo?",
    "Are You Willing To Move To Oslo?",
    "ARE YOU WILLING TO MOVE TO OSLO?",
    "Are you willing to relocate?",
    "Can you work in tromsø?",
    "Do you live in norway?",
    "Are you allowed to work in the UK?",
    "Can you start on 1 March?",
    "Can you start by 01/03/2027?",
    "Are you free in march?",
    "Will you graduate before 2027?",
    "Have you worked for Fernbrook before?",
    "How did you hear about our company?",
    "Have you applied before?",
    "How would you do as a map designer?",
    "What do you know of kestrelmaps.example?",
    "What is your gender?",
    "Are you a protected veteran?",
    "Do you have a disability?",
  ],
  ar: [
    "لماذا تريد العمل لدينا؟",
    "هل ترغب في الانتقال إلى أوسلو؟",
    "ما الذي يعجبك في هذه الوظيفة؟",
    "هل تعيش في النرويج؟",
    "هل يمكنك البدء في يناير؟",
    "لماذا تريد العمل في شركة النورس؟",
    "ما هو جنسك؟",
  ],
  de: [
    "Warum möchten Sie bei uns arbeiten?",
    "Sind Sie bereit, nach Oslo zu ziehen?",
    "Was reizt Sie an dieser Stelle?",
    "Leben Sie in Norwegen?",
    "Haben Sie eine Schwerbehinderung?",
  ],
  fr: ["Pourquoi souhaitez-vous nous rejoindre ?", "Êtes-vous prêt à déménager à Oslo ?"],
  es: ["¿Por qué quiere trabajar con nosotros?", "¿Vive en Noruega?"],
  pt: ["Por que você quer trabalhar conosco?", "Você mora em Oslo?"],
  it: ["Perché vuole lavorare con noi?", "È disposto a trasferirsi a Oslo?"],
  nl: ["Waarom wil je bij ons werken?", "Woont u in Oslo?"],
  pl: ["Dlaczego chce Pan pracować w naszej firmie?", "Czy mieszka Pani w Oslo?"],
  ru: ["Почему Вы хотите работать у нас?", "Готовы ли Вы переехать в Осло?"],
  tr: ["Neden bizimle çalışmak istiyorsunuz?", "Oslo'da yaşıyor musunuz?"],
  sv: ["Varför vill du jobba hos oss?", "Bor du i Oslo?"],
  ja: [
    "当社を志望した理由を教えてください。",
    "東海茶で働きたい理由は？",
    "ノルウェーに住んでいますか？",
  ],
  zh: ["您为什么想加入我们？", "您住在挪威吗？"],
  ko: ["저희 회사에 지원한 동기는 무엇입니까?", "노르웨이에 거주하십니까?"],
  hi: ["आप हमारे साथ काम क्यों करना चाहते हैं?", "क्या आप नॉर्वे में रहते हैं?"],
  he: ["למה תרצה לעבוד אצלנו?"],
  fa: ["چرا می‌خواهید با ما کار کنید؟", "آیا در نروژ زندگی می‌کنید؟"],
};

void test("one about the employer, the job, a place, a date or who the person is stands alone", () => {
  for (const [language, questions] of Object.entries(ALONE))
    for (const question of questions)
      assert.equal(key(question, { language }), undefined, `${language}: ${question}`);
});

void test("a posting in one language can have its form in another", () => {
  assert.equal(key("Warum möchten Sie bei uns arbeiten?"), undefined);
  assert.equal(key("Why do you want to join us?", { language: "sv" }), undefined);
  assert.ok(key("Wie hoch ist Ihre Gehaltsvorstellung?") !== undefined);
});
