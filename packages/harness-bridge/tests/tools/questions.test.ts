// ac_ask_user and ac_qa_lookup over MCP, as Codex calls them, on a real workspace folder (PRD,
// Journey B step 7, and ARCHITECTURE §3.6): the fill turn's agent asks the person what the profile
// and the saved answers do not answer, and ApplyCalm answers at once. Claude chose these while
// the owner was away (PROGRESS, Questions 15).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, waitingQuestions } from "@applycalm/core/questions";
import { endRun, runsOf } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { Schema } from "effect";
import { QuestionToolkit } from "../../src/tools/questions.ts";
import {
  call,
  type FillRun,
  Found,
  kinds,
  looked,
  saved,
  slowTest,
  statuses,
  store,
  withRun,
} from "./fill-run.ts";
import {
  HELD_NAMING,
  HELD_QUESTIONS,
  NAMED_IN_PASSING,
  NAMING_HISTORY,
  ORDINARY_QUESTIONS,
  PAST_READS,
  PAST_READS_QUESTION,
  PERSON_QUESTIONS,
  WORK_HISTORY,
} from "./person-shapes.ts";
import { ODD_ASKS, PERSON_DRAFTS } from "./person-drafts.ts";
import { CITIES, COUNCIL_FORMS, fitted, ROLES, STATUS_FORMS } from "./long-forms.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = {
  question: "Why do you want to work at Kestrel Maps?",
  draft: "I have drawn maps couriers read for five years.",
  saveable: false,
};
const START = "When could you start?";
const VISA = "Do you need a visa to work in the United Kingdom?";
const OPEN = "Do you have any questions for us?";

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("questions", body);

/** The words of a refusal, as the agent reads them. */
const messageOf = (result: Awaited<ReturnType<typeof call>>) => result?.content[0]?.text ?? "";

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

void test("ac_ask_user tells the agent to write no word of a field only the person fills, and offers a passport as a held question (Questions 83 to 85)", () => {
  const description = QuestionToolkit.tools.ac_ask_user.description ?? "";
  assert.match(
    description,
    /Never ask for a government ID, a date of birth, bank details or a password, and write none of their words in a question or a draft, even in passing, as 'a bank' or 'card' and 'number' far apart:/,
  );
  assert.match(description, /such as 'Do you have a passport\?', is asked/);
  assert.doesNotMatch(description, /bank account in the UK/);
});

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

void slowTest(
  "a question for a government ID, a date of birth, bank details or a password is refused with no card, as is one whose words name one, held or not, and a field's name under its group's, while one whether the person holds a passport is asked",
  () =>
    withFill(async ({ server, folder, application, asked }) => {
      // Their words name such a field, though they ask only whether the person holds one or name
      // a bank in passing (Questions 83 and 84).
      const naming = [
        ...HELD_NAMING,
        ...NAMED_IN_PASSING,
        "Do you have a bank account in Ireland?",
        "Do you have a BIC handy?",
      ];
      for (const question of [...PERSON_QUESTIONS, ...naming]) {
        const result = await call(server, "ac_ask_user", { question });
        assert.equal(result?.isError, true, question);
        assert.match(messageOf(result), /only the person fills/, question);
        // The agent asks a question that needs none of them again in other words (Question 84).
        assert.match(
          messageOf(result),
          /^\{"message":"ApplyCalm asks no question whose words name a government ID, a date of birth, bank details or a password, even in passing or whether the person holds one: only the person fills those fields\. Ask a question that needs none of them again in other words that name none and still ask what the form asks, and leave one that only such words ask to the person\. /,
          question,
        );
        assert.match(
          messageOf(result),
          /Go on with the form's other fields\. Ask every question still to ask, and end your turn when you asked any this turn\. When you asked none, call ac_handoff with sensitive_field/,
          question,
        );
      }
      for (const ask of [
        {
          question: "What did you build in your last role?",
          draft: "Highlights:\n- Built the bank account checks for new customers",
        },
        ...NAMING_HISTORY.map((draft, at) => ({ question: `Tell us about role ${at + 1}`, draft })),
      ]) {
        const result = await call(server, "ac_ask_user", ask);
        assert.equal(result?.isError, true, ask.draft);
        assert.match(messageOf(result), /only the person fills/, ask.draft);
      }
      assert.deepEqual(await kinds(folder, application), []);
      assert.equal(asked(), 0);
      for (const ask of [
        ...HELD_QUESTIONS.map((question) => ({ question })),
        ...ORDINARY_QUESTIONS.map((question) => ({ question })),
        ...WORK_HISTORY.map((draft, at) => ({ question: `Tell us about role ${at + 1}`, draft })),
      ]) {
        const held = await call(server, "ac_ask_user", ask);
        assert.equal(held?.isError, false, ask.question);
      }
      assert.equal(
        asked(),
        HELD_QUESTIONS.length + ORDINARY_QUESTIONS.length + WORK_HISTORY.length,
      );
    }),
);

void test("a question whether the person holds a field only they fill is kept as one that takes only Yes or No, with no draft, and any other takes words", () =>
  withFill(async ({ server, folder, application, asked }) => {
    const ireland = "Do you have a passport issued in Ireland?";
    const arabic = "هل لديك جواز سفر ساري المفعول؟";
    const staff = "Office (optional): Number of staff";
    for (const ask of [
      { question: ireland, draft: "Yes, since 2030" },
      { question: arabic },
      { question: START, draft: "From 1 March" },
      { question: staff },
      { question: OPEN, draft: "How does the team review designs?" },
    ])
      assert.equal((await call(server, "ac_ask_user", ask))?.isError, false, ask.question);
    const events = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(
      events.map((event) =>
        event.kind === "question" ? [event.question, event.draft, event.yesNo === true] : [],
      ),
      [
        [ireland, "", true],
        [arabic, "", true],
        [START, "From 1 March", false],
        [staff, "", false],
        [OPEN, "How does the team review designs?", false],
      ],
    );
    assert.equal(asked(), 5);
  }));

void test("a question or draft that holds an odd character is refused with no card, and the agent asks again in plain characters (Question 93)", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const ask of ODD_ASKS) {
      const result = await call(server, "ac_ask_user", ask);
      assert.equal(result?.isError, true, ask.question);
      assert.equal(
        messageOf(result),
        JSON.stringify({
          message:
            "ApplyCalm asks no question and shows no draft that holds a character no reader sees, such as a zero-width space, a mark of direction or a control, or an odd mark or letter, such as an Arabic digit, sign or tatweel inside or beside an English word, a Cyrillic or Greek letter inside a Latin word, any word whose letters come from two scripts, a phonetic letter or a mark of the Quran's: the person could read its words one way and ApplyCalm another. Ask this question again in plain characters. Ask every question still to ask, and end your turn when you asked any this turn.",
        }),
        ask.question,
      );
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

void test("a draft that asks for a government ID, a date of birth, bank details or a password, or leaves a line for one, is refused with no card, and the agent asks again without it", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const ask of PERSON_DRAFTS) {
      const result = await call(server, "ac_ask_user", ask);
      assert.equal(result?.isError, true, ask.draft);
      assert.equal(
        messageOf(result),
        JSON.stringify({
          message:
            "ApplyCalm shows no draft whose words name a government ID, a date of birth, bank details or a password, even in passing: only the person fills those fields. Ask this question again with a draft that leaves out those words, or with no draft. Ask every question still to ask, and end your turn when you asked any this turn.",
        }),
        ask.draft,
      );
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

// Each passes the reader's 100,000 reads of the guard, in about 1 s here with plain words and
// about 3 s with a mark in each word (Question 86).
void slowTest(
  "a question and draft with so many parts, brackets or marks that reading them would hold the app are refused in words of their own",
  () =>
    withFill(async ({ server, folder, application }) => {
      const mark = String.fromCharCode(0x301);
      for (const ask of [
        PAST_READS,
        { question: "a", draft: PAST_READS.draft.replaceAll(/(\S+) (\S+)/gu, "($1)($2)") },
        { question: "a", draft: PAST_READS.draft.replaceAll(" w", ` w${mark}`) },
      ]) {
        const result = await call(server, "ac_ask_user", ask);
        assert.equal(result?.isError, true, ask.draft.slice(0, 40));
        assert.equal(
          messageOf(result),
          JSON.stringify({
            message:
              "ApplyCalm reads no question or draft with so many parts, brackets or marks. Ask this question again in plain words, with a shorter draft or no draft. Ask every question still to ask, and end your turn when you asked any this turn.",
          }),
        );
      }
      assert.deepEqual(await kinds(folder, application), []);
    }),
);

/** Asks each long form of `forms`, padded to the most the schema allows, and sees each card shown. */
const asksLong = (forms: readonly { question: string; draft: string }[]) =>
  withFill(async ({ server, asked }) => {
    for (const [at, { question, draft }] of forms.entries()) {
      const long = await call(server, "ac_ask_user", {
        question: question.padEnd(1000),
        draft: draft.padEnd(4000),
      });
      assert.equal(long?.isError, false, `${at}: ${question.slice(0, 40)}`);
    }
    assert.equal(asked(), forms.length);
  });

// Each read of a long form takes most of a second here and about three on CI's computers, so the
// forms are parted among tests.
void slowTest(
  "a long form's question and draft are asked, whatever mark ends each line of its question",
  () =>
    // Each line of a long form's question may end in a mark, as a question or a sentence does.
    asksLong(
      ["", "?", "؟", ":", ".", "!"].map((end) => ({
        question: fitted((at) => `${ROLES[at % 3] ?? ""} [${at}]${end}`, 1000),
        draft: fitted((at) => `Field ${at} (${CITIES[at % 8] ?? ""}): value ${at * 7}`, 4000),
      })),
    ),
);

void slowTest("a long form of the councils' rounds is asked", () => asksLong(COUNCIL_FORMS));

void slowTest("a long form with a star or a bracketed status on each line is asked", () =>
  asksLong(STATUS_FORMS),
);

void test("a question whose lines lead to their answers with dots is asked", () =>
  withFill(async ({ server, asked }) => {
    const dots = ".".repeat(60);
    const result = await call(server, "ac_ask_user", {
      question: `When could you start?\nNotice period ${dots} 4 weeks\nEarliest start ${dots} March`,
      draft: `Notice period ${dots} 4 weeks\nEarliest start ${dots} 1 March`,
    });
    assert.equal(result?.isError, false);
    assert.equal(asked(), 1);
  }));

const LONG = JSON.stringify({
  message:
    "ApplyCalm reads no question or draft with so many parts, brackets or marks. Ask this question again in plain words, with a shorter draft or no draft. Ask every question still to ask, and end your turn when you asked any this turn.",
});

void slowTest(
  "a question that would take seconds of the app's work to read is refused in words of its own",
  () =>
    withFill(async ({ server, folder, application, asked }) => {
      const result = await call(server, "ac_ask_user", { question: PAST_READS_QUESTION });
      assert.equal(result?.isError, true);
      assert.equal(messageOf(result), LONG);
      assert.deepEqual(await kinds(folder, application), []);
      assert.equal(asked(), 0);
    }),
);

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

void test("ac_qa_lookup leaves out a saved answer whose question asks for a field only the person fills, as one saved before ac_ask_user refused it", () =>
  withFill(async ({ server, folder, other }) => {
    await saved(folder, other, "What is your passport number?", "K0000000");
    await saved(folder, other, START, "From 1 March");
    await saved(folder, other, "Passport details: Number", "K0000000");
    for (const [question, found] of [
      ["", [START]],
      ["passport number", []],
      ["When can you start?", [START]],
    ] as const) {
      const result = await call(server, "ac_qa_lookup", { question });
      assert.equal(result?.isError, false);
      const { answers } = Schema.decodeUnknownSync(Found)(result?.structuredContent);
      assert.deepEqual(
        answers.map((answer) => answer.question),
        found,
        question,
      );
    }
  }));

const FERNHILL = {
  company: "Fernhill Alloys",
  roleTitle: "Materials Analyst",
  location: "York",
  sourceUrl: "https://jobs.example.com/fernhill-alloys/analyst",
  status: "in_progress" as const,
};

void test('ac_qa_lookup reads a saved answer by the question it was last given to, as a tax ID saved to "TIN" after an answer to "Tin", and none to a question whose words name a bank account, on two lines or one', () =>
  withFill(async ({ server, folder, other }) => {
    // Each on an application of its own, as one application asks a question once.
    const another = () => store(folder, addApplication(FERNHILL));
    await saved(folder, other, "TIN", "ZZ-0000");
    assert.deepEqual(await looked(server, ""), []);
    await saved(folder, await another(), "Tin", "Worked with it");
    assert.deepEqual(await looked(server, ""), [["Tin", "Worked with it"]]);
    await saved(folder, await another(), "TIN", "ZZ-0000");
    assert.deepEqual(await looked(server, ""), []);
    await saved(folder, await another(), "Do you have\na bank account?", "Yes");
    assert.deepEqual(await looked(server, ""), []);
    // Held, though its words name a bank account (Question 83).
    await saved(folder, await another(), "Do you have a bank account?", "Yes, in the UK");
    assert.deepEqual(await looked(server, ""), []);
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

void test("ac_ask_user keeps the saved answer its draft translates, and refuses one that is not saved", () =>
  withRun("from-saved", async ({ server, folder, other, application, asked }) => {
    await saved(folder, other, "متى يمكنك البدء؟", "من أول مارس");
    const found = await call(server, "ac_qa_lookup", { question: "" });
    const [start] = Schema.decodeUnknownSync(Found)(found?.structuredContent).answers;
    assert.equal(start?.language, "ar");
    const ask = { question: "When can you start?", draft: "From 1 March" };
    const gone = await call(server, "ac_ask_user", { ...ask, fromSaved: 999 });
    assert.equal(gone?.isError, true);
    assert.match(gone?.content[0]?.text ?? "", /without fromSaved/);
    assert.equal(asked(), 0);
    const kept = await call(server, "ac_ask_user", { ...ask, fromSaved: start.id });
    assert.equal(kept?.isError, false);
    const [waiting] = await store(folder, waitingQuestions(application));
    assert.deepEqual(waiting?.original, { text: "من أول مارس", language: "ar" });
  }));
