// What forAgent reads of the saved questions ac_qa_lookup finds, and how long it and personOnly
// read.
import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { askVerdict, forAgent, personOnly } from "../../src/tools/person-only.ts";
import { type FillRun, looked, saveMany, slowTest, withRun } from "./fill-run.ts";
import {
  ARABIC_READS,
  countedDraft,
  MIXED_NUMBERS,
  ODD_ASKS,
  PARTED_DRAFTS,
  PARTED_QUESTIONS,
  UNSEEN,
} from "./person-drafts.ts";
import {
  HELD_NAMING,
  HELD_QUESTIONS,
  NAMED_IN_PASSING,
  NAMING_HISTORY,
  ORDINARY_QUESTIONS,
  PAST_READS,
  PAST_READS_QUESTION,
  parted,
  WORK_HISTORY,
} from "./person-shapes.ts";

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("person-only", body);

/** The milliseconds the whole process worked since `since`, the reader's worker thread with it. */
function workedSince(since: NodeJS.CpuUsage): number {
  const { user, system } = process.cpuUsage(since);
  return (user + system) / 1000;
}

/**
 * Puts a clock that each look moves on by `step` ms in place of this thread's own until `t` ends,
 * so the count of reads decides a test and the speed of the computer does not. It tells the time.
 */
function standInClock(t: TestContext, step: number): () => number {
  // A mock of node:test keeps every call it hears, and these are hundreds of thousands.
  const real: unknown = Reflect.get(process, "threadCpuUsage");
  let looks = 0;
  Reflect.set(process, "threadCpuUsage", (since?: NodeJS.CpuUsage) => {
    looks += 1;
    return { user: Math.round(looks * step * 1000) - (since?.user ?? 0), system: 0 };
  });
  t.after(() => void Reflect.set(process, "threadCpuUsage", real));
  return () => looks * step;
}

void slowTest(
  "ac_qa_lookup reads only the saved questions its words find, and reads new ones for at most 5 s of the app's work, the rest on a later lookup",
  () =>
    withFill(async ({ server, folder, other }) => {
      const parts = ["Project", "Scope", "Methods", "Tools", "Role", "Deliverables", "Skills"];
      const lines = (at: number) =>
        [...parts, "Results"].map((part) => `${part} ${at}`).join(" / ");
      const projects = Array.from({ length: 200 }, (_, at) =>
        [
          `Describe your work on project Nivora ${at}.`,
          ...Array.from({ length: 10 }, (_none, line) => lines(line + 1)),
        ].join("\n"),
      );
      await saveMany(
        folder,
        other,
        projects.map((project) => [project, "Made a sample report."]),
      );
      // The reader works in a thread of its own, whose clock no stand-in here reaches.
      const worked = async (question: string) => {
        const since = process.cpuUsage();
        const found = await looked(server, question);
        assert.ok(workedSince(since) < 7_500, `${question}: ${workedSince(since)} ms`);
        return found.length;
      };
      assert.equal(await worked("Notice period"), 0);
      const counts = [];
      while (counts.at(-1) !== projects.length && counts.length < projects.length)
        counts.push(await worked(""));
      assert.equal(counts.at(-1), projects.length);
    }),
);

void test("forAgent reads the shortest saved questions first, stops at its CPU budget, and resumes on the next call without handing over a sensitive question", (t) => {
  const notice = { question: "Notice in weeks?", answer: "4 weeks" };
  const passport = {
    question: "What is the passport number on your current travel document?",
    answer: "K0000000",
  };
  const work = { question: "What did you do in your last role?", answer: "Kept the books." };
  const start = { question: "When could you start if we made you an offer?", answer: "In March" };
  const all = [start, work, passport, notice];
  // Advance the CPU clock by 0.1 ms per reading so the longer question cannot finish in 5 ms.
  let micros = 0;
  t.mock.method(process, "threadCpuUsage", (since?: NodeJS.CpuUsage) => {
    micros += 100;
    return { user: micros - (since?.user ?? 0), system: 0 };
  });
  assert.deepEqual(forAgent(all, 5), [notice]);
  // The first unread question always gets its full time. Zero leaves none for a second.
  assert.deepEqual(forAgent(all, 0), [work, notice]);
  assert.deepEqual(forAgent(all, 0), [start, work, notice]);
  // The passport number stays private both before and after the reader reaches it.
  assert.deepEqual(forAgent(all, 0), [start, work, notice]);
});

void test("ac_qa_lookup leaves out each saved question too long to read and reads the next in the same lookup", () =>
  withFill(async ({ server, folder, other }) => {
    // Each is short as saved and over 2,000 characters once its ligatures are spelled out.
    const grown = Array.from({ length: 12 }, (_, at) => `Project ${at}: ${"ﷺ".repeat(112)}`);
    const start =
      "What is the earliest date you could start this role if we offered it to you after the interview and gave you time to finish your current notice period?";
    await saveMany(folder, other, [
      ...grown.map((question): readonly [string, string] => [question, "Made a sample report."]),
      [start, "From 1 March"],
    ]);
    assert.deepEqual(await looked(server, ""), [[start, "From 1 March"]]);
  }));

void test("ac_qa_lookup leaves out a saved answer to a question whether the person holds a thing that goes on past it, or whose words name a field only they fill, and keeps one that asks no more", () =>
  withFill(async ({ server, folder, other }) => {
    const held = "Do you have a valid UK passport?";
    // Saved before Question 83, whose words name a bank account.
    await saveMany(folder, other, [
      ["Do you have a bank account IBAN?", "XX00 0000 0000 0000"],
      ["Do you have a bank account disclose your IBAN", "XX00 0000"],
      ["Do you have a bank account in the UK?", "Yes"],
      [held, "Yes"],
    ]);
    assert.deepEqual(await looked(server, "Do you have"), [[held, "Yes"]]);
  }));

void test("ac_qa_lookup leaves out a saved answer whose question holds an odd character, as an Arabic question saved with a mark of direction, so the agent asks it again in plain characters (Question 102)", () =>
  withFill(async ({ server, folder, other }) => {
    const notice = "ما مدة الإشعار لديك؟";
    await saveMany(folder, other, [
      [`${String.fromCharCode(0x200f)}${notice}`, "أربعة أسابيع"],
      [`Email ${String.fromCharCode(0x2709, 0xfe0f)} updates`, "Weekly"],
      [notice, "شهر"],
    ]);
    assert.deepEqual(await looked(server, ""), [[notice, "شهر"]]);
  }));

/** A question longer than PAST_READS_QUESTION that stays under the reads, so it is read after it. */
const LONG_START = `When could you start? ${Array.from(
  { length: 40 },
  (_, at) => `tell us about the notice you must give ${at}`,
).join(", ")}.`;

void test("forAgent reads on past a saved question refused for its reads within the 5 s", (t) => {
  assert.ok(LONG_START.length > PAST_READS_QUESTION.length);
  // Each read of the guard takes 0.01 ms here, about what it takes on the owner's computer.
  const clock = standInClock(t, 0.01);
  const [first, refused, last] = ["Relocation", PAST_READS_QUESTION, LONG_START].map(
    (question) => ({ question }),
  );
  assert.ok(first !== undefined && refused !== undefined && last !== undefined);
  assert.deepEqual(forAgent([last, refused, first]), [last, first]);
  assert.ok(clock() < 5_000, `${clock()} ms`);
});

void slowTest(
  "ac_qa_lookup leaves out a saved question refused for its reads and hands on the one after it",
  () =>
    withFill(async ({ server, folder, other }) => {
      const start = LONG_START;
      // No other test reads "Relocation" here, so it is read first and the long question after it.
      await saveMany(folder, other, [
        ["Relocation", "Yes, within the UK"],
        [PAST_READS_QUESTION, "Made a sample report."],
        [start, "From 1 March"],
      ]);
      // Each lookup reads one of the three at least, however slow the computer is.
      let found = await looked(server, "");
      for (let more = 2; more > 0 && found.length < 2; more -= 1) found = await looked(server, "");
      assert.equal(found.length, 2);
      assert.deepEqual(
        new Set(found.map(([question]) => question)),
        new Set(["Relocation", start]),
      );
    }),
);

void test("a question and draft past 100,000 of the guard's reads are refused as long with any time left, and under them the clock refuses (Question 86)", (t) => {
  // Each read of the guard takes 0.01 ms here, about what it takes on the owner's computer.
  const clock = standInClock(t, 0.01);
  assert.equal(personOnly(PAST_READS, 60_000), "long");
  assert.equal(personOnly({ question: PAST_READS_QUESTION }, 60_000), "long");
  // The count stops each in about 1 s, far before its 60 s.
  assert.ok(clock() < 10_000, `${clock()} ms`);
  // A question of 78,000 reads is read in full, and refused when its time runs out first.
  assert.equal(personOnly({ question: parted("count") }, 60_000), undefined);
  assert.equal(personOnly({ question: parted("count") }, 50), "long");
});

void test("a question and draft of exactly 100,000 of the guard's reads are read, one more is refused as long, and the reads for a card of Yes or No count too (Question 86)", () => {
  const work = "Tell us about your work";
  assert.deepEqual(askVerdict({ question: work, draft: countedDraft(954) }, 60_000), {
    refusal: undefined,
    yesNo: false,
  });
  assert.equal(personOnly({ question: work, draft: countedDraft(955) }, 60_000), "long");
  const held = { question: "Do you have a passport?", draft: countedDraft(953) };
  assert.equal(personOnly(held, 60_000), "long");
});

void test("a read of Arabic words counts as three of the guard's reads, so a draft of them is refused as long far before the clock on any computer (Question 101)", (t) => {
  // Each read takes 0.15 ms here, about three times what an Arabic one takes on the owner's computer.
  const clock = standInClock(t, 0.15);
  assert.equal(personOnly(ARABIC_READS, 60_000), "long");
  // The count stops it at a third of the reads, in 5 s, and would take 15 s for them all.
  assert.ok(clock() < 10_000, `${clock()} ms`);
});

void test("a question's options are read as its draft is: with the question, for odd characters and for length", () => {
  const question = "Which of these can you show us?";
  assert.deepEqual(askVerdict({ question, options: ["A letter", "A reference"] }), {
    refusal: undefined,
    yesNo: false,
  });
  // The question names the thing and an option its number, which neither does alone.
  for (const ask of [
    { question, options: ["A letter", "Passport number"] },
    { question: "Passport details", options: ["Number: 12"] },
  ])
    assert.notEqual(personOnly(ask), undefined, JSON.stringify(ask));
  assert.equal(personOnly({ question, options: ["A letter", "Date of birth"] }), "options");
  assert.equal(personOnly({ question, options: ["A let\u200bter"] }), "options");
  // The card shows all three together, so they are read together.
  const parts = { question: "Which details?", draft: "Passport", options: ["Number: 12", "None"] };
  assert.equal(personOnly({ question: parts.question, draft: parts.draft }), undefined);
  assert.equal(personOnly({ question: parts.question, options: parts.options }), undefined);
  assert.equal(personOnly(parts), "options");
  assert.equal(
    personOnly({ question, options: Array.from({ length: 12 }, () => "\ufdfa".repeat(300)) }),
    "options",
  );
});

void test("a read given 0.1 s of a draft past its reads stops near them", (t) => {
  // Each read of the guard takes 0.01 ms here, about what it takes on the owner's computer.
  const clock = standInClock(t, 0.01);
  assert.equal(personOnly(PAST_READS, 100), "long");
  // It looks at the time at each read, so the time ends it, and the count would at 1,000 ms.
  assert.ok(clock() > 100 && clock() < 1_000, `${clock()} ms`);
});

void slowTest(
  "a question whether the person holds a field only they fill takes only Yes or No, and a refused or any other question does not",
  () => {
    // A thing before a place, and an Arabic thing, whose number stands before it, as "رقم رخصة".
    const placed = [
      "Do you have a BRP in the UK?",
      "Do you have an account in the UK?",
      "Do you have a card issued in the UK?",
      "Do you have an account with your details?",
      "Do you have a driver's license?",
      "Do you have a driver’s license in Texas?",
      "هل لديك رخصة سارية؟",
      "هل لديك إقامة في الإمارات؟",
      "هل لديك حساب؟",
    ];
    for (const question of [...HELD_QUESTIONS, ...placed])
      assert.deepEqual(askVerdict({ question }), { refusal: undefined, yesNo: true }, question);
    const drafted = {
      question: "Do you have a passport issued in Ireland?",
      draft: "Yes, since 2030",
    };
    assert.deepEqual(askVerdict(drafted), { refusal: undefined, yesNo: true });
    for (const ask of [
      ...ORDINARY_QUESTIONS.map((question) => ({ question })),
      { question: "When could you start?", draft: "From 1 March" },
      { question: "Do you need a visa to work in the United Kingdom?" },
      { question: "Do you have any questions for us?", draft: "How does the team review designs?" },
      { question: "Do you have experience with React?", draft: "Yes, four years" },
      { question: "هل لديك أي أسئلة لنا؟" },
      { question: "Do you have a portfolio?", draft: "https://rana.example" },
      { question: "Do you have a notice period?", draft: "4 weeks" },
      { question: "Have you got a driving test booked?" },
      { question: "هل لديك خبرة في التصميم؟", draft: "نعم، خمس سنوات" },
      { question: "Do you have a library card?" },
      { question: "Do you have a LinkedIn account?", draft: "Yes, under my own name" },
      { question: "Do you have experience with card payments?", draft: "Yes, three years" },
      { question: "Do you have experience with passport verification?", draft: "Yes, two years" },
      { question: "Do you have experience in tax?", draft: "Yes, five years in corporate tax" },
      { question: "Do you have experience with network routing?", draft: "Yes, BGP and OSPF" },
      ...WORK_HISTORY.map((draft, at) => ({ question: `Tell us about role ${at + 1}`, draft })),
    ])
      assert.deepEqual(askVerdict(ask), { refusal: undefined, yesNo: false }, ask.question);
    const passport = { question: "What is your passport number?" };
    assert.deepEqual(askVerdict(passport), { refusal: "question", yesNo: false });
  },
);

void test("a question or draft whose words name a field only the person fills is refused, held or not, however far apart the words stand (Questions 83 to 85)", () => {
  // Held questions whose words name a bank account, a card's date, a passport's number, a BIC or
  // a SWIFT code, and words the guard reads alone as such a field's.
  for (const question of [
    ...HELD_NAMING,
    "هل لديك حساب بنكي رقمك؟",
    "هل لديك رقم جواز سفرك؟",
    // Arabic's "your" on a number's name, as in "رقمك", leaves the number's name (Question 97).
    "هل لديك إقامة رقمك؟",
    "هل لديك بطاقة رقمك؟",
    "هل لديك حساب رقمك؟",
    "Do you have a bank account with your details?",
    "Do you have a bank card with MM YY?",
    "Do you have a BIC with your full details?",
    "Do you have a swift code in the United Kingdom?",
    "Do you have a bank account in Ireland?",
    ...NAMED_IN_PASSING,
    "Have you worked at a bank?",
    "Have you worked at a bank's partner?",
    "Do you have a passport? What is your phone number?",
    "Which of these do you write daily: Swift code, Kotlin or Dart?",
  ])
    assert.deepEqual(askVerdict({ question }), { refusal: "question", yesNo: false }, question);
  for (const draft of [
    ...NAMING_HISTORY,
    "Analyst at Cedar Bank",
    "I built the card payments flow used by a number of shops.",
    "Ran the birth registration project for a council.\nDate: 2031",
    "I led the team that built the login and password reset pages.",
  ])
    assert.deepEqual(
      askVerdict({ question: "Tell us about your last role", draft }),
      { refusal: "draft", yesNo: false },
      draft,
    );
});

void test("a question or draft that holds an odd character is refused, and the agent asks again in plain characters (Question 93)", () => {
  const asks = [
    ...UNSEEN.flatMap((unseen) => [
      { question: `Your Pass${unseen}word` },
      { question: "Tell us", draft: `IB${unseen}AN: ` },
    ]),
    ...ODD_ASKS,
  ];
  for (const ask of asks)
    assert.deepEqual(askVerdict(ask), { refusal: "odd", yesNo: false }, JSON.stringify(ask));
});

// The owner's answer of 2026-12-23, which holds for questions as for fields.
void test("a question or draft that mixes Latin letters with Japanese, Chinese, Korean or Hindi ones, or holds Persian's joiner, is asked, and its private words are found", () => {
  const joiner = "\u200C";
  const plain = [
    // A cost of Question 96 until that answer.
    { question: "What size of Tシャツ do you wear?" },
    { question: "Eメールで連絡してもよいですか？" },
    { question: "入社できる日をYYYY年MM月DD日の形で教えてください。" },
    { question: "自己PR", draft: "Orchard LaneでSupportチームのLeaderとして働きました。" },
    { question: "LinkedIn프로필이 있습니까?" },
    { question: "आपका Emailपता क्या है?" },
    { question: `چرا می${joiner}خواهید با ما کار کنید؟` },
    { question: "چرا؟", draft: `مهارت${joiner}های من در پشتیبانی نرم${joiner}افزار است.` },
  ];
  for (const ask of plain) assert.equal(personOnly(ask), undefined, ask.question);
  const named = [
    "登录Password是什么？",
    "カードNoを教えてください。",
    "口座Numberを教えてください。",
    "여권No를 알려 주세요.",
    "आपका आधारNumber क्या है?",
    `आपकी जन्म${joiner}तिथि क्या है?`,
    `رمز${joiner}عبور شما چیست؟`,
    `شماره${joiner}ی حساب شما چیست؟`,
    `کد${joiner}ملی شما چیست؟`,
  ];
  for (const question of named) assert.equal(personOnly({ question }), "question", question);
  const draft = "口座No: ";
  assert.equal(personOnly({ question: "ご回答ください。", draft }), "draft");
  for (const question of [`Pass${joiner}word`, `メ${joiner}ール`, "Passwロrd", "Eмейл"])
    assert.equal(personOnly({ question }), "odd", question);
});

/** Whether a card opens for `question` with `draft`. */
const opens = (question: string, draft?: string) =>
  personOnly(draft === undefined ? { question } : { question, draft }) === undefined;

// The council's finding of 2026-12-24: such a text was refused whole before that answer.
void test("a question that mixes scripts or holds a joiner and may ask for a private thing in joined words opens no card", () => {
  const joiner = "\u200C";
  for (const question of [
    `رمز${joiner}عبورتان چیست؟`,
    `رمزعبورتان را بنویسید تا وارد نرم${joiner}افزار شویم`,
    `لطفا گذرواژه${joiner}تان را بنویسید`,
    `کدملی${joiner}تان چیست؟`,
    `کدملیتان را می${joiner}خواهند`,
    `شماره${joiner}حسابتان چیست؟`,
    `شمارهحسابتان را می${joiner}خواهند`,
    `شماره${joiner}کارت${joiner}تان چیست؟`,
    `تاریخ${joiner}تولدتان چیست؟`,
    `تاریختولدتان را می${joiner}خواهند`,
    // Kurdish, Pashto and Marathi, which no table reads.
    `وشەی نهێنی${joiner}ت چییە؟`,
    `ستاسو پټ${joiner}نوم څه دی؟`,
    `तुमची खरी ओळख${joiner}क्रमांक काय आहे?`,
  ])
    assert.equal(opens(question), false, question);
  assert.equal(opens("چرا؟", `شمارهحسابم${joiner}ها: `), false);
  for (const question of [
    `چرا این شغل را می${joiner}خواهید؟`,
    `چند سال سابقه${joiner}ی کار دارید؟`,
    `کدام زبان${joiner}ها را می${joiner}دانید؟`,
    `آپ کی مہارت${joiner}یں کیا ہیں؟`,
    `आपने Reactमें कितने साल काम किया है?`,
  ])
    assert.equal(opens(question), true, question);
});

void test("a question or draft whose words name such a field once read without a bracket, in one form of each letter, parted at a sign, or with a number's name in one language and a document's in the other, is refused", () => {
  for (const question of [...MIXED_NUMBERS, ...PARTED_QUESTIONS])
    assert.deepEqual(askVerdict({ question }), { refusal: "question", yesNo: false }, question);
  for (const { question, draft } of [
    { question: "Passport details", draft: "رقم: " },
    { question: "تفاصيل جواز السفر", draft: "Number: " },
    ...PARTED_DRAFTS,
  ])
    assert.deepEqual(askVerdict({ question, draft }), { refusal: "draft", yesNo: false }, draft);
});
