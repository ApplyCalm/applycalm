// ac_ask_user and ac_qa_lookup over MCP, as Codex calls them, on a real workspace folder (PRD,
// Journey B step 7, and ARCHITECTURE §3.6): the fill turn's agent asks the person what the profile
// and the saved answers do not answer, and ApplyCalm answers at once. Claude chose these while
// the owner was away (PROGRESS, Questions 15).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { Schema } from "effect";
import { call, type FillRun, kinds, statuses, store, withRun } from "./fill-run.ts";
import {
  HELD_QUESTIONS,
  ORDINARY_QUESTIONS,
  parted,
  PERSON_QUESTIONS,
  WORK_HISTORY,
} from "./person-shapes.ts";
import { PERSON_DRAFTS } from "./person-drafts.ts";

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
      ...ORDINARY_QUESTIONS.map((question) => ({ question })),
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
    const ordinary = HELD_QUESTIONS.length + ORDINARY_QUESTIONS.length;
    assert.equal(asked(), ordinary + 2 + WORK_HISTORY.length);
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

/** `count` lines, each `line` of its index. */
const lines = (count: number, line: (at: number) => string) =>
  Array.from({ length: count }, (_, at) => line(at)).join("\n");

/** "number" with the letters that bit `at` sets in capitals, as each form is read on its own. */
const casesOf = (at: number) =>
  "number"
    .split("")
    .map((letter, place) => ((at >> place) & 1 ? letter.toUpperCase() : letter))
    .join("");

void test("a question and draft with so many parts, brackets or marks that reading them would hold the app are refused in words of their own", () =>
  withFill(async ({ server, folder, application }) => {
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
  }));

const ROLES = [
  "Tell us about each role you held (title, team size, tools used). [part 1]",
  "Include: dates (from - to), the employer (name, city) and what changed [numbers welcome].",
  "Answer in under 200 words / use bullet points if you like (optional).",
];
const CITIES = ["Austin", "Leeds", "Lyon", "Porto", "Oslo", "Dubai", "Cairo", "Amman"];
// Forms of the councils' rounds, each with a label before a colon on every line of its draft.
const COUNCIL_FORMS = [
  {
    question: lines(
      16,
      (n) => `Role ${n} (Design / UX) - task ${n} (review / planning) - topic ${n}`,
    ),
    draft: lines(120, (n) => `Project ${n} (design): role ${n}${n < 35 ? "; tags: design" : ""}`),
  },
  {
    question: fitted((at) => `${ROLES[at % 3] ?? ""} [${at + 1}]`, 1000),
    draft: fitted((at) => `Task ${at} (${CITIES[at % 8] ?? ""}): done ${at}`, 4000),
  },
  {
    question: fitted((at) => `Project ${at} (${CITIES[at % 8] ?? ""}) overview`, 980),
    draft: fitted((at) => `Entry ${at} (${CITIES[at % 8] ?? ""}): yes`, 3990),
  },
];
// Forms with a star or a bracketed status on each line, as a form marks what the person must fill.
const STATUS_FORMS = [
  {
    question: lines(
      14,
      (at) =>
        `Project ${at + 1} (optional) / Output ${at + 1} (design) - Test ${at + 1} (optional): result`,
    ),
    draft: lines(110, (at) => `Task ${at + 1} / stage ${at + 1} (optional): done`),
  },
  {
    question: fitted((at) => `Role ${at} (${CITIES[at % 8] ?? ""}) (required)`, 1000),
    draft: fitted((at) => `Task ${at} (${CITIES[at % 8] ?? ""}) (required): done ${at}`, 4000),
  },
  {
    question: fitted((at) => `Project ${at} (${CITIES[at % 8] ?? ""}) overview *`, 1000),
    draft: fitted((at) => `Entry ${at} (${CITIES[at % 8] ?? ""}) *: yes`, 4000),
  },
  {
    question: fitted((at) => `Engineer [${at + 1}]`, 1000),
    draft: fitted((at) => `Task ${at} (${CITIES[at % 8] ?? ""}) (optional): done ${at}`, 4000),
  },
  {
    question: fitted((at) => `مشروع ${at + 1} (${CITIES[at % 8] ?? ""}) (مطلوب)`, 1000),
    draft: fitted((at) => `مهمة ${at + 1} (${CITIES[at % 8] ?? ""}) (مطلوب): تم`, 4000),
  },
  {
    question: fitted((at) => `${ROLES[at % 3] ?? ""} (${at})`, 1000),
    draft: fitted((at) => `Field ${at} (${CITIES[at % 8] ?? ""})*: value ${at * 7}`, 4000),
  },
  {
    question: fitted((at) => `${ROLES[at % 3] ?? ""} [${at}] (required)`, 1000),
    draft: fitted(
      (at) => `Field ${at} (${CITIES[at % 8] ?? ""}) (required): value ${at * 7}`,
      4000,
    ),
  },
];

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

// Each read of a long form takes most of a second, so the forms are parted among tests, each well
// inside the 10 s the suite gives a test.
void test("a long form's question and draft are asked, whatever mark ends each line of its question", () =>
  // Each line of a long form's question may end in a mark, as a question or a sentence does.
  asksLong(
    ["", "?", "؟", ":", ".", "!"].map((end) => ({
      question: fitted((at) => `${ROLES[at % 3] ?? ""} [${at}]${end}`, 1000),
      draft: fitted((at) => `Field ${at} (${CITIES[at % 8] ?? ""}): value ${at * 7}`, 4000),
    })),
  ));

void test("a long form of the councils' rounds is asked", () => asksLong(COUNCIL_FORMS));

void test("a long form with a star or a bracketed status on each line is asked", () =>
  asksLong(STATUS_FORMS));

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

/** A character of a run of Chinese ones, each a name of its own the read has not read. */
const hanOf = (at: number) => String.fromCodePoint(0x4e00 + at);

void test("a draft whose brackets hold names read before, inside a line that takes long to unbracket, is refused near 2 s of the app's own work", () =>
  withFill(async ({ server, folder, application, asked }) => {
    const read = Array.from({ length: 25 }, (_, line) =>
      Array.from({ length: 12 }, (_none, at) => `${hanOf(line * 12 + at)}:`).join(""),
    );
    const names = Array.from({ length: 300 }, (_, at) => `(${hanOf(at)})`).join("");
    const deep = `(${"\uFDFA".repeat(220)}${"(".repeat(1117)}${names}${")".repeat(1118)}:`;
    const since = process.threadCpuUsage();
    const result = await call(server, "ac_ask_user", {
      question: "a",
      draft: [...read, ...Array.from({ length: 8 }, () => "a"), deep].join("\n"),
    });
    const { user, system } = process.threadCpuUsage(since);
    assert.equal(messageOf(result), LONG);
    // The read stops at 2 s of its work and the steps between its checks of the time are short.
    assert.ok((user + system) / 1000 < 5_000, `${(user + system) / 1000} ms`);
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

/** The questions of the answers ac_qa_lookup finds for `question`, and their answers. */
async function looked(server: FillRun["server"], question: string) {
  const result = await call(server, "ac_qa_lookup", { question });
  assert.equal(result?.isError, false);
  return Schema.decodeUnknownSync(Found)(result?.structuredContent).answers.map(
    ({ question: asked, answer }) => [asked, answer],
  );
}

void test('ac_qa_lookup reads a saved answer by the question it was last given to, as a tax ID saved to "TIN" after an answer to "Tin", and an answer to a held question saved over one to it on two lines', () =>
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
    await saved(folder, await another(), "Do you have a bank account?", "Yes, in the UK");
    assert.deepEqual(await looked(server, ""), [["Do you have a bank account?", "Yes, in the UK"]]);
  }));

void test("ac_qa_lookup reads only the saved questions its words find, and reads new ones for at most 1 s of the app's work, the rest on a later lookup", () =>
  withFill(async ({ server, folder, other }) => {
    const parts = ["Project", "Scope", "Methods", "Tools", "Role", "Deliverables", "Skills"];
    const lines = (at: number) => [...parts, "Results"].map((part) => `${part} ${at}`).join(" / ");
    const projects = Array.from({ length: 80 }, (_, at) =>
      [
        `Describe your work on project Nivora ${at}.`,
        ...Array.from({ length: 10 }, (_none, line) => lines(line + 1)),
      ].join("\n"),
    );
    for (const project of projects) await saved(folder, other, project, "Made a sample report.");
    const worked = async (question: string) => {
      const since = process.threadCpuUsage();
      const found = await looked(server, question);
      const { user, system } = process.threadCpuUsage(since);
      assert.ok((user + system) / 1000 < 1_500, `${question}: ${(user + system) / 1000} ms`);
      return found.length;
    };
    assert.equal(await worked("Notice period"), 0);
    const counts = [];
    while (counts.at(-1) !== projects.length && counts.length < projects.length)
      counts.push(await worked(""));
    assert.equal(counts.at(-1), projects.length);
  }));

void test("ac_qa_lookup reads the shortest saved questions first, so an answer saved after slower ones is found at once, and gives no answer whose question it has not read", () =>
  withFill(async ({ server, folder, other }) => {
    const slow = ["a", "b", "c"].map(parted);
    for (const question of slow) await saved(folder, other, question, "Kept the books.");
    // The longest, so read last, and an answer given before ac_ask_user refused its question.
    await saved(folder, other, `${parted("d")}\nPassport number`, "K0000000");
    await saved(folder, other, "Notice period", "4 weeks");
    const lookups = [];
    for (const _ of Array.from({ length: 6 })) {
      const since = process.threadCpuUsage();
      lookups.push(await looked(server, ""));
      const { user, system } = process.threadCpuUsage(since);
      assert.ok((user + system) / 1000 < 2_500, `${(user + system) / 1000} ms`);
    }
    assert.ok(lookups[0]?.some(([question]) => question === "Notice period"));
    assert.ok(lookups.every((found) => found.every(([, answer]) => answer !== "K0000000")));
    assert.deepEqual(
      lookups
        .at(-1)
        ?.map(([question]) => question)
        .toSorted(),
      ["Notice period", ...slow].toSorted(),
    );
  }));

void test("ac_qa_lookup leaves out each saved question too long to read and reads the next in the same lookup", () =>
  withFill(async ({ server, folder, other }) => {
    // Each is short as saved and over 2,000 characters once its ligatures are spelled out.
    const grown = Array.from({ length: 12 }, (_, at) => `Project ${at}: ${"ﷺ".repeat(112)}`);
    for (const question of grown) await saved(folder, other, question, "Made a sample report.");
    const start =
      "What is the earliest date you could start this role if we offered it to you after the interview and gave you time to finish your current notice period?";
    await saved(folder, other, start, "From 1 March");
    assert.deepEqual(await looked(server, ""), [[start, "From 1 March"]]);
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
