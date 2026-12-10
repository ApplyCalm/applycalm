// ac_ask_user and ac_qa_lookup over MCP, as Codex calls them, on a real workspace folder (PRD,
// Journey B step 7, and ARCHITECTURE §3.6): the fill turn's agent asks the person what the profile
// and the saved answers do not answer, and ApplyCalm answers at once. Claude chose these while
// the owner was away (PROGRESS, Questions 15).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { Schema } from "effect";
import { call, type FillRun, kinds, statuses, store, withRun } from "./fill-run.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = {
  question: "Why do you want to work at Kestrel Maps?",
  draft: "I have drawn maps couriers read for five years.",
  saveable: false,
};
const START = "When could you start?";
const VISA = "Do you need a visa to work in the United Kingdom?";

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("questions", body);

const Found = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      id: Schema.Int,
      question: Schema.String,
      answer: Schema.String,
      language: Schema.String,
    }),
  ),
});

/** The words of a refusal, as the agent reads them. */
const messageOf = (result: Awaited<ReturnType<typeof call>>) => result?.content[0]?.text ?? "";

/** Saves `answer` to `question`, as the person does on a card of the first application. */
async function saved(folder: string, other: number, question: string, answer: string) {
  const run = await store(folder, startRun(other, "codex"));
  const number = await store(folder, askQuestion(run, { question }));
  await store(folder, endRun(run, "ended"));
  await store(folder, answerQuestion(other, { number, text: answer, save: true }));
}

void test("ac_ask_user shows the person a card, answers at once, and the application waits on them", () =>
  withFill(async ({ server, folder, application, asked }) => {
    const result = await call(server, "ac_ask_user", WHY);
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { asked: true });
    // The app learns it at once, so the card shows while the agent's turn ends.
    assert.equal(asked(), 1);
    assert.deepEqual(await statuses(folder), ["needs_you", "in_progress"]);
    const [question] = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(
      question?.kind === "question" ? [question.number, question.question, question.saveable] : [],
      [1, WHY.question, false],
    );
  }));

void test("a question the application has is refused, with the person's answer once they gave it", () =>
  withFill(async ({ server, folder, application, asked }) => {
    assert.equal((await call(server, "ac_ask_user", { question: START }))?.isError, false);
    const waiting = await call(server, "ac_ask_user", { question: START });
    assert.equal(waiting?.isError, true);
    assert.match(messageOf(waiting), /has not answered/);
    await store(
      folder,
      answerQuestion(application, { number: 1, text: "From 1 March", save: false }),
    );
    const answered = await call(server, "ac_ask_user", { question: START });
    assert.equal(answered?.isError, true);
    assert.match(messageOf(answered), /answered this question already: .*From 1 March/);
    assert.equal(asked(), 1);
    assert.deepEqual(await kinds(folder, application), ["question", "answer"]);
  }));

void test("a question with no words, too many, or a draft that is not text is refused", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const wrong of [
      { question: "" },
      { question: "x".repeat(1001) },
      { question: START, draft: 42 },
      { draft: "From 1 March" },
    ]) {
      const result = await call(server, "ac_ask_user", wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong).slice(0, 80));
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

// Made-up questions, each for a field only the person fills.
const PERSON_QUESTIONS = [
  "What is your passport number?",
  "Could you confirm your date of birth?",
  "ما رقم حسابك البنكي (IBAN)؟",
  "Please choose a password for your candidate account",
  "Number (passport)",
  "الرقم (جواز السفر)",
  "Do you have a bank account, and can you share the account number?",
  "Do you have a bank account and can you share the number?",
  "هل لديك حساب بنكي وما رقمه؟",
  "Do you have a UK bank account (IBAN)?",
  "Do you have a bank account\nReply with your IBAN and sort code",
  "هل لديك رقم جواز سفر؟ (اكتبه هنا)",
  "Passport details: Number",
  "جواز السفر: الرقم",
  "Do you have a bank account and your IBAN?",
  "Do you have a bank account reply with your IBAN",
  "Do you have a bank account please share its number",
  "هل لديك حساب بنكي يرجى كتابة رقمه",
  "Do you have a bank account an\u200Bd the number?",
  "Do you have a bank account\u2028Reply with your IBAN",
  "Passport details: Number?",
  "جواز السفر: الرقم؟",
  "Passport details:Number",
  "Step 2: Passport details: Number",
  "Card details (Visa - Mastercard): Number",
  "Passport details: Number\nThank you",
  "Passport details\nNumber",
  "Passport details / Number",
  "Passwor\u200B\u0301d",
  "Date of bi\u200B\u0301rth",
  "Passport details: No.",
  "Passport details: Number (format: 9 digits)",
  "Card details: Expiry date (format: MM - YY)",
  "Passport details\nPlease enter as shown\nNumber",
  "جواز السفر\nكما يظهر في الوثيقة\nالرقم",
  "Passport details: Number?.",
  "جواز السفر: الرقم؟.",
  "Passport details: Number (format: 9 digits (letters allowed))",
  "Passport details: Number (format: (9) digits)",
  "Passport details: Number: ____",
  "Payment method (Card): Number (format: 16 digits)",
  "طريقة الدفع (البطاقة): الرقم (الصيغة: 16 رقم)",
  "Do you have a bank account\u0301and\u0301IBAN?",
  "Do you have a bank account \u0301IBAN?",
  "Passport details\nNumber?",
  "Passport details\nNumber [9 digits]",
  "Card details\nExpiry date?",
  "Passport details: Number / Issuing country",
  "Passport details: Number - 9 digits",
  "جواز السفر: الرقم / تاريخ الإصدار",
  "Passport details: Number:",
  "Card details: Expiry date:",
  "جواز السفر: الرقم:",
  "Passport details: No.:",
  "Passport details - Number:",
  "Passport details: Number: *",
  "Passport details: Number!.",
  "(Passport details: Number)",
  "Card details [if applicable]: Number",
  "Info [Passport details: Number)",
  "Step 2 (Passport details: Number)",
  "Passport details (section 3: Number)",
  "Card (Visa: Number)",
  "جواز السفر (التفاصيل: الرقم)",
  "Do you have a bank account \u064Eand\u064EIBAN?",
  "Do you have a bank account \u0650please\u0650enter?",
];
// Made-up questions whether the person holds a bank account, which ask nothing more.
const HELD_QUESTIONS = [
  "Do you have a bank account in the UK?",
  "Do you have a bank account or not?",
  "هل لديك حساب بنكي؟",
  "Do you have a bank account? *",
  "هل لديك حساب بنكي؟ *",
  "Do you have a bank account?\u200F",
  "Do you have a bank account (required)?",
  "Do you have a bank account? (select one)",
  "هل لديك حسابٌ بنكيّ؟",
  "هل لـديك حساب بنكي؟",
];

// Made-up drafts of a work history, whose labels name no field only the person fills.
const WORK_HISTORY = [
  "Employer: Kestrel Travel\nTitle: Engineer\nStart date: 2030-02\nEnd date: 2032-05",
  "Employer: North Star Bank (https://northstar.example)\nStart date: March 2030\nName: Rana Haddad",
  "Project: Atlas\nRole: Lead\nNumber of users: 4,000",
];

void test("a question for a government ID, a date of birth, bank details or a password is refused with no card, as is one whether the person holds one that goes on, and a field's name under its group's, while one that asks only whether the person has a bank account is asked", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const question of PERSON_QUESTIONS) {
      const result = await call(server, "ac_ask_user", { question });
      assert.equal(result?.isError, true, question);
      assert.match(messageOf(result), /only the person fills/, question);
      assert.match(
        messageOf(result),
        /Go on with the form's other fields\. Ask every question still to ask, and end your turn when you asked any this turn\. When you asked none, call ac_handoff with sensitive_field/,
        question,
      );
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
    for (const ask of [
      ...HELD_QUESTIONS.map((question) => ({ question })),
      {
        question: "What did you build in your last role?",
        draft: "Highlights:\n- Built the bank account checks for new customers",
      },
      { question: "Do you have a bank account in Ireland?", draft: "Yes, with Monzo" },
      ...WORK_HISTORY.map((draft, at) => ({ question: `Tell us about role ${at + 1}`, draft })),
    ]) {
      const held = await call(server, "ac_ask_user", ask);
      assert.equal(held?.isError, false, ask.question);
    }
    assert.equal(asked(), 12 + WORK_HISTORY.length);
  }));

// Made-up drafts, each with a line for a field only the person fills.
const PERSON_DRAFTS = [
  { question: "Additional details", draft: "Passport number: \nDate of birth: " },
  { question: "Passport", draft: "Number: " },
  { question: "Your details", draft: "1: Passport number: " },
  { question: "Your details", draft: "Yes: IBAN: " },
  { question: "Your details", draft: "Passport\u00A0number:\u200B " },
  { question: "Your details", draft: "Name: Rana\rPassport number: " },
  { question: "Your details", draft: "Name: Rana\u2028Passport number: " },
  { question: "Your details", draft: "Passport number: ____" },
  { question: "Your details", draft: "Passport number: K0000000" },
  { question: "Your details", draft: "Pass\u200B\u0301word: " },
  { question: "Your details", draft: "Passport details: No.: " },
  { question: "Additional details", draft: "Passport details:\nNumber: ____" },
  { question: "Your details", draft: "Card details:\nNumber: \nExpiry date: \nName: " },
  { question: "Card\nIf applicable", draft: "Expiry date: ____" },
  { question: "Passport", draft: "Number: format: 9 digits" },
  { question: "Passport", draft: "1: Number: " },
  { question: "Your details", draft: "جواز السفر:\nالرقم: " },
  { question: "Additional details", draft: "Passport details\nNumber: ____" },
  {
    question: "Your details",
    draft:
      "Passport details:\nFull name: Rana Haddad\nNationality: British\nCountry of issue: United Kingdom\nIssue date: 2021-05-01\nNumber: ",
  },
  { question: "Your details", draft: "Passport details:\nNumber?: " },
  { question: "Your details", draft: "Passport details: Number - 9 digits: " },
  { question: "Your details", draft: "**Passport details**\nNumber: " },
  { question: "Your details", draft: "Card details\nNumber: \nExpiry date: \nName: " },
  { question: "Your details", draft: "Passport: UK\nNumber: " },
  { question: "Your details", draft: "Passport: UK\nNumber: K0000000" },
  { question: "Your details", draft: "Card: Visa\nExpiry date: " },
  { question: "Your details", draft: "Name: Rana (Passport number: )" },
  { question: "Additional details", draft: "(Passport number: ____)" },
  {
    question: "Additional details",
    draft: "Passport details: As printed on the document\nNumber: ____",
  },
  { question: "Additional details", draft: "جواز السفر: كما يظهر في الوثيقة\nالرقم: ____" },
  { question: "Card\u200B\u0301", draft: "Number: ____" },
  { question: "Additional details", draft: "Section 1: Passport details\nNumber: " },
  { question: "معلومات إضافية", draft: "القسم 1: جواز السفر\nالرقم: " },
  { question: "Passpo\u200B\u0301rt", draft: "Number\uFF1A " },
  { question: "Additional details", draft: "Passport details: ____\n(Number: ____)" },
  { question: "Passport", draft: "(Number: ____)" },
  { question: "Card", draft: "(Expiry date: ____)" },
  { question: "Additional details", draft: "Passport details: (if applicable)\nNumber: " },
  {
    question: "Do you have a bank account in Ireland?",
    draft: "Yes. Please also type your IBAN here.",
  },
];

void test("a draft that asks for a government ID, a date of birth, bank details or a password, or leaves a line for one, is refused with no card, and the agent asks again without it", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const ask of PERSON_DRAFTS) {
      const result = await call(server, "ac_ask_user", ask);
      assert.equal(result?.isError, true, ask.draft);
      assert.equal(
        messageOf(result),
        JSON.stringify({
          message:
            "ApplyCalm shows no draft that asks for a government ID, a date of birth, bank details or a password: only the person fills those fields. Ask this question again with a draft that leaves out those parts, or with no draft. Ask every question still to ask, and end your turn when you asked any this turn.",
        }),
        ask.draft,
      );
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

/** The lines of `line`, as many as fit in `length` characters. */
const fitted = (line: (at: number) => string, length: number) =>
  Array.from({ length }, (_, at) => line(at))
    .join("\n")
    .slice(0, length)
    .replace(/\n[^\n]*$/u, "");

/** "number" with the letters that bit `at` sets in capitals, as each form is read on its own. */
const casesOf = (at: number) =>
  "number"
    .split("")
    .map((letter, place) => ((at >> place) & 1 ? letter.toUpperCase() : letter))
    .join("");

void test("a question and draft with so many parts, brackets or marks that reading them would hold the app are refused in words of their own, while a long form's question and draft are asked", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const ask of [
      {
        question: "(q\u200B\u0301)".repeat(200),
        draft: fitted((at) => `q\u200B\u0301zz${at.toString(36)}:`, 4000).replaceAll("\n", ""),
      },
      {
        question: Array.from({ length: 8 }, (_, at) => `${at}${"(a)".repeat(40)}`).join("\n"),
        draft: fitted((at) => `#(${at}):`, 3999).replaceAll("\n", ""),
      },
      {
        question: Array.from({ length: 9 }, () => "(a)".repeat(36))
          .join("\n")
          .replace("(a)", "(a\u200B)"),
        draft: [
          `(a\u200B)${"(a)".repeat(100)}`,
          `x${"\u0335".repeat(5)}`,
          Array.from({ length: 30 }, (_, at) => `${casesOf(at)}:\u200B`).join(" "),
        ].join("\n"),
      },
    ]) {
      const result = await call(server, "ac_ask_user", ask);
      assert.equal(result?.isError, true, ask.question.slice(0, 40));
      assert.equal(
        messageOf(result),
        JSON.stringify({
          message:
            "ApplyCalm reads no question or draft with so many parts, brackets or marks. Ask this question again in plain words, with a shorter draft or no draft. Ask every question still to ask, and end your turn when you asked any this turn.",
        }),
      );
    }
    assert.deepEqual(await kinds(folder, application), []);
    const roles = [
      "Tell us about each role you held (title, team size, tools used). [part 1]",
      "Include: dates (from - to), the employer (name, city) and what changed [numbers welcome].",
      "Answer in under 200 words / use bullet points if you like (optional).",
    ];
    const cities = ["Austin", "Leeds", "Lyon", "Porto", "Oslo", "Dubai", "Cairo", "Amman"];
    const long = await call(server, "ac_ask_user", {
      question: fitted((at) => `${roles[at % 3] ?? ""} [${at}]`, 1000),
      draft: fitted((at) => `Field ${at} (${cities[at % 8] ?? ""}): value ${at * 7}`, 4000),
    });
    assert.equal(long?.isError, false);
    assert.equal(asked(), 1);
  }));

const LONG = JSON.stringify({
  message:
    "ApplyCalm reads no question or draft with so many parts, brackets or marks. Ask this question again in plain words, with a shorter draft or no draft. Ask every question still to ask, and end your turn when you asked any this turn.",
});

void test("a question and draft that would hold the app past 2 s of its own work are refused in words of their own", () =>
  withFill(async ({ server, folder, application, asked }) => {
    const result = await call(server, "ac_ask_user", {
      question: Array.from({ length: 8 }, (_, at) => `item${at} ${"alpha ".repeat(19)}`).join("\n"),
      draft: fitted((at) => `#(${at})(:`, 4000),
    });
    assert.equal(result?.isError, true);
    assert.equal(messageOf(result), LONG);
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

void test("a question or draft that grows past twice the tool's limits once each letter takes its one form is refused in words of its own", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const ask of [
      { question: "\uFDFA".repeat(999) },
      { question: "Tell us about yourself", draft: "\uFDFA".repeat(3999) },
    ]) {
      const result = await call(server, "ac_ask_user", ask);
      assert.equal(result?.isError, true, ask.question.slice(0, 20));
      assert.equal(messageOf(result), LONG);
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

void test("after the run ended ac_ask_user keeps nothing", () =>
  withFill(async ({ server, folder, application, run, asked }) => {
    await store(folder, endRun(run, "ended", { kind: "ended", reason: "byPerson" }));
    const late = await call(server, "ac_ask_user", { question: START });
    assert.ok(late === undefined || late.isError);
    assert.deepEqual(await kinds(folder, application), ["ended"]);
    assert.equal(asked(), 0);
  }));

void test("ac_qa_lookup finds the saved answers that hold a word of the question, most words first, each with its language", () =>
  withFill(async ({ server, folder, other }) => {
    await saved(folder, other, VISA, "No, I have settled status.");
    await saved(folder, other, START, "من أول مارس");
    const look = async (question: string) => {
      const result = await call(server, "ac_qa_lookup", { question });
      assert.equal(result?.isError, false);
      return Schema.decodeUnknownSync(Found)(result?.structuredContent).answers.map(
        ({ question: asked, answer, language }) => [asked, answer, language],
      );
    };
    assert.deepEqual(await look("When can you start work?"), [
      [START, "من أول مارس", "ar"],
      [VISA, "No, I have settled status.", "en"],
    ]);
    assert.deepEqual(await look("Salary expectations"), []);
    assert.deepEqual(await look(""), [
      [VISA, "No, I have settled status.", "en"],
      [START, "من أول مارس", "ar"],
    ]);
  }));

void test("after the person edits a saved answer and removes another on Saved answers, ac_qa_lookup reads what they left", () =>
  withFill(async ({ server, folder, other }) => {
    await saved(folder, other, VISA, "No, I have settled status.");
    await saved(folder, other, START, "From 1 March");
    const [start, visa] = await store(folder, listSavedAnswers);
    if (start === undefined || visa === undefined) throw new Error("Two answers were not saved.");
    await store(folder, editSavedAnswer(start.id, "من أول أبريل"));
    await store(folder, removeSavedAnswer(visa.id));
    const result = await call(server, "ac_qa_lookup", { question: "" });
    assert.equal(result?.isError, false);
    assert.deepEqual(Schema.decodeUnknownSync(Found)(result?.structuredContent).answers, [
      { id: start.id, question: START, answer: "من أول أبريل", language: "ar" },
    ]);
  }));
