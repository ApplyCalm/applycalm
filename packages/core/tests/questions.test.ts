// The questions the agent asks the person while it fills (PRD, Journey B step 7), their answers,
// and the answers the person saves for later applications (ARCHITECTURE §6.2). Claude chose these
// while the owner was away (PROGRESS, Questions 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handBack, handOff, keepFilled } from "../src/fill.ts";
import { dueTurn } from "../src/fit.ts";
import {
  AlreadyAnswered,
  AlreadyAsked,
  answerQuestion,
  askQuestion,
  givenAnswers,
  lastRunAsked,
  pauseQuestions,
  NoSuchQuestion,
  NoSuchSavedAnswer,
  QuestionAnswered,
  savedAnswers,
  waitingQuestions,
  WordsOnly,
  YesOrNoOnly,
} from "../src/questions.ts";
import { endRun, RunEnded, runsOf, startRun } from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import {
  approved,
  atTime,
  failure,
  inStore,
  iso,
  lastEvents,
  MINUTE,
  NOW,
  status,
} from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work at Kestrel Maps?";
const START = "When could you start?";
const READY = { reason: "ready_to_submit" as const, message: "Read the form, then submit." };
const BANK = "Do you have a bank account in the UK?";
const BANK_AR = "هل لديك حساب مصرفي في المملكة المتحدة؟";
const BANK_MARKED = "Do you have a bank account (مطلوب)?";
// More Arabic letters and digits than Latin letters, but fewer Arabic letters alone.
const PASSPORT_DATED = "Do you have a passport ساري المفعول حتى عام ٢٠٢٨؟";
// An Arabic question after an English list's mark, with fewer Arabic letters than Latin ones.
const SWIFT_AR = "Q1. هل لديك SWIFT code؟";
// Arabic openings the bridge reads as held: after an arrow and its emoji mark, in the letters'
// other forms, and parted by an invisible joiner, space or direction mark. Code points keep the
// formatter off them.
const mark = (...points: number[]) => String.fromCodePoint(...points);
const ARABIC_FORMS = [
  `${mark(0x27a1, 0xfe0f)}هل لديك حساب بنكي؟`,
  `${mark(0xfeeb, 0xfede)} لديك حساب بنكي؟`,
  `ه${mark(0x200d)}ل لديك حساب بنكي؟`,
  `ه${mark(0x200b)}ل لديك حساب بنكي؟`,
  `ه${mark(0x200f)}ل لديك حساب بنكي؟`,
];
const ACCOUNT = "Sort code 12-34-56, account 87654321";
/** The words a Yes or a No is kept as, as main reads them from the message files. */
const WORDS = { en: { yes: "Yes", no: "No" }, ar: { yes: "نعم", no: "لا" } };

/** A fill run of an approved application, which has asked `questions`. */
const asking = async (folder: string, ...questions: Parameters<typeof askQuestion>[1][]) => {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  for (const question of questions) await atTime(folder, NOW, askQuestion(fill, question));
  return { application, fill };
};

/** The person's answer to question `number` of `application`, a minute after the questions. */
const reply = (folder: string, application: number, number: number, text: string) =>
  atTime(folder, NOW + MINUTE, answerQuestion(application, { number, text, save: false }));
/** The same, saved for later applications. */
const replySaving = (folder: string, application: number, number: number, text: string) =>
  atTime(folder, NOW + MINUTE, answerQuestion(application, { number, text, save: true }));

const eventsOf = async (folder: string, application: number, run: number) =>
  (await inStore(folder, runsOf(application))).find((each) => each.id === run)?.events ?? [];

void test("a question the agent asks waits on the person, numbered in its application, and no turn is due while it waits", () =>
  inFolder(async (folder) => {
    const why = { question: WHY, draft: "I like maps couriers can read.", saveable: false };
    const { application } = await asking(folder, why, { question: START });
    assert.deepEqual(await lastEvents(folder, application, 2), [
      { kind: "question", number: 1, ...why, at: iso(NOW) },
      { kind: "question", number: 2, question: START, draft: "", saveable: true, at: iso(NOW) },
    ]);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    const waiting = await inStore(folder, waitingQuestions(application));
    assert.deepEqual(
      waiting.map((question) => question.number),
      [1, 2],
    );
  }));

void test("the answer to the last waiting question puts the application in progress, and the fill turn is due", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: WHY }, { question: START });
    await atTime(folder, NOW, endRun(fill, "ended"));
    await reply(folder, application, 2, "From 1 March");
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await reply(folder, application, 1, "Maps couriers read at a glance.");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    const at = iso(NOW + MINUTE);
    assert.deepEqual((await eventsOf(folder, application, fill)).slice(-2), [
      { kind: "answer", number: 2, text: "From 1 March", saved: false, at },
      { kind: "answer", number: 1, text: "Maps couriers read at a glance.", saved: false, at },
    ]);
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [
      { question: WHY, answer: "Maps couriers read at a glance." },
      { question: START, answer: "From 1 March" },
    ]);
  }));

void test("the answer to the last question of an application the person moved out of work is kept, and the move stays", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: START });
    await atTime(folder, NOW, endRun(fill, "ended"));
    await atTime(folder, NOW, moveApplication(application, "archived"));
    await reply(folder, application, 1, "From 1 March");
    assert.deepEqual(await status(folder), [{ status: "archived" }]);
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [
      { question: START, answer: "From 1 March" },
    ]);
  }));

void test("an answer the person saves is kept for later applications, once per question, under the words it was last given to, in its language", () =>
  inFolder(async (folder) => {
    const first = await asking(folder, { question: START }, { question: WHY, saveable: false });
    await replySaving(folder, first.application, 1, "From 1 March");
    await replySaving(folder, first.application, 2, "Maps couriers read.");
    const kept = await inStore(folder, savedAnswers);
    assert.deepEqual(
      kept.map(({ question, answer, language }) => ({ question, answer, language })),
      [{ question: START, answer: "From 1 March", language: "en" }],
    );
    assert.deepEqual((await eventsOf(folder, first.application, first.fill)).at(-1), {
      kind: "answer",
      number: 2,
      text: "Maps couriers read.",
      saved: false,
      at: iso(NOW + MINUTE),
    });
    const later = "  when could you START? ";
    const second = await asking(folder, { question: later });
    await replySaving(folder, second.application, 1, "من أول مارس");
    const again = await inStore(folder, savedAnswers);
    assert.deepEqual(
      again.map(({ question, answer, language }) => ({ question, answer, language })),
      [{ question: later, answer: "من أول مارس", language: "ar" }],
    );
  }));

void test("a question asked with a handoff ready to submit waits on the person, and after its answer the fill turn is due", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: WHY });
    await atTime(folder, NOW, handOff(fill, READY));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await reply(folder, application, 1, "Maps couriers read.");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("a late takeover survives reopening and leaves the saved answer for Hand back", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: WHY }, { question: START });
    await reply(folder, application, 1, "Maps couriers read.");
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    await inStore(folder, pauseQuestions(application, fill));
    await reply(folder, application, 2, "From 1 March.");
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, lastRunAsked(application)), false);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    await inStore(folder, handBack(application));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [
      { question: WHY, answer: "Maps couriers read." },
      { question: START, answer: "From 1 March." },
    ]);
  }));

void test("a question asked after a handoff in the same turn waits, and its answer makes the fill turn due", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder);
    await atTime(folder, NOW, handOff(fill, { reason: "button_needs_human", message: "Next." }));
    await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await reply(folder, application, 1, "Maps couriers read.");
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("a handoff ready to submit after the answers were typed makes the application ready", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: WHY });
    await atTime(folder, NOW, endRun(fill, "ended"));
    await reply(folder, application, 1, "Maps couriers read.");
    const next = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, handOff(next, READY));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("asking again a question that waits is refused, and one the person answered is refused with their answer", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: WHY });
    const same = askQuestion(fill, { question: "  why do you want to work at KESTREL maps? " });
    assert.ok((await failure(folder, same)) instanceof AlreadyAsked);
    await atTime(folder, NOW, endRun(fill, "ended"));
    await reply(folder, application, 1, "Maps couriers read.");
    const next = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    const refused = await failure(folder, askQuestion(next, { question: WHY }));
    assert.ok(refused instanceof AlreadyAnswered);
    assert.equal(refused.answer, "Maps couriers read.");
  }));

void test("an answer to a question that is not there, or answered already, is refused", () =>
  inFolder(async (folder) => {
    const { application } = await asking(folder, { question: WHY });
    const none = answerQuestion(application, { number: 2, text: "Yes", save: false });
    assert.ok((await failure(folder, none)) instanceof NoSuchQuestion);
    await reply(folder, application, 1, "Maps couriers read.");
    const twice = answerQuestion(application, { number: 1, text: "Again", save: false });
    assert.ok((await failure(folder, twice)) instanceof QuestionAnswered);
  }));

void test("a question keeps the options its form offers, each once, and takes one of them or other words", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const HEARD = "How did you hear about us?";
    const options = ["LinkedIn", "A friend", "LinkedIn", "Other"];
    await atTime(folder, NOW, askQuestion(fill, { question: HEARD, options }));
    await atTime(folder, NOW, askQuestion(fill, { question: BANK, options: ["Yes", "No"] }, true));
    await atTime(folder, NOW, askQuestion(fill, { question: START, options: [] }));
    const asked = { kind: "question", draft: "", saveable: true, at: iso(NOW) };
    assert.deepEqual(await lastEvents(folder, application, 3), [
      { ...asked, number: 1, question: HEARD, options: ["LinkedIn", "A friend", "Other"] },
      // A held question takes Yes or No in ApplyCalm's own words, never the form's.
      { ...asked, number: 2, question: BANK, yesNo: true },
      { ...asked, number: 3, question: START },
    ]);
    await reply(folder, application, 1, "A friend");
    await reply(folder, application, 3, "In March");
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [
      { question: HEARD, answer: "A friend" },
      { question: START, answer: "In March" },
    ]);
  }));

void test("a question that takes only Yes or No keeps no draft, refuses words, and keeps a choice in the question's language", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: BANK, draft: ACCOUNT }, true));
    await atTime(folder, NOW, askQuestion(fill, { question: BANK_AR, saveable: false }, true));
    await atTime(folder, NOW, askQuestion(fill, { question: BANK_MARKED, saveable: false }, true));
    await atTime(
      folder,
      NOW,
      askQuestion(fill, { question: PASSPORT_DATED, saveable: false }, true),
    );
    await atTime(folder, NOW, askQuestion(fill, { question: SWIFT_AR, saveable: false }, true));
    const asked = { kind: "question", draft: "", yesNo: true, at: iso(NOW) };
    assert.deepEqual(await lastEvents(folder, application, 5), [
      { ...asked, number: 1, question: BANK, saveable: true },
      { ...asked, number: 2, question: BANK_AR, saveable: false },
      { ...asked, number: 3, question: BANK_MARKED, saveable: false },
      { ...asked, number: 4, question: PASSPORT_DATED, saveable: false },
      { ...asked, number: 5, question: SWIFT_AR, saveable: false },
    ]);
    const words = answerQuestion(application, { number: 1, text: ACCOUNT, save: true });
    assert.ok((await failure(folder, words)) instanceof YesOrNoOnly);
    assert.deepEqual(await inStore(folder, givenAnswers(application)), []);
    const yes = { number: 1, choice: "yes" as const, words: WORDS, save: true };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, yes));
    const no = { number: 2, choice: "no" as const, words: WORDS, save: true };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, no));
    const marked = { number: 3, choice: "yes" as const, words: WORDS, save: false };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, marked));
    const dated = { number: 4, choice: "yes" as const, words: WORDS, save: false };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, dated));
    const swift = { number: 5, choice: "no" as const, words: WORDS, save: false };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, swift));
    // A form's mark in Arabic, as "(مطلوب)", or Arabic words and digits leave an English question's
    // answer in English, and English words an Arabic question's answer in Arabic.
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [
      { question: BANK, answer: "Yes" },
      { question: BANK_AR, answer: "لا" },
      { question: BANK_MARKED, answer: "Yes" },
      { question: PASSPORT_DATED, answer: "Yes" },
      { question: SWIFT_AR, answer: "لا" },
    ]);
    const kept = await inStore(folder, savedAnswers);
    assert.deepEqual(
      kept.map(({ question, answer, language }) => ({ question, answer, language })),
      [{ question: BANK, answer: "Yes", language: "en" }],
    );
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a Yes to an Arabic question after an emoji's mark, in its letters' other forms or parted by an invisible mark, is kept in Arabic", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    for (const question of ARABIC_FORMS)
      await atTime(folder, NOW, askQuestion(fill, { question, saveable: false }, true));
    for (const number of ARABIC_FORMS.keys()) {
      const yes = { number: number + 1, choice: "yes" as const, words: WORDS, save: false };
      await atTime(folder, NOW + MINUTE, answerQuestion(application, yes));
    }
    assert.deepEqual(
      await inStore(folder, givenAnswers(application)),
      ARABIC_FORMS.map((question) => ({ question, answer: "نعم" })),
    );
  }));

void test("a question that takes words refuses a Yes or a No given as a choice", () =>
  inFolder(async (folder) => {
    const { application } = await asking(folder, { question: START });
    const yes = { number: 1, choice: "yes" as const, words: WORDS, save: false };
    const choice = answerQuestion(application, yes);
    assert.ok((await failure(folder, choice)) instanceof WordsOnly);
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), [
      { kind: "question", number: 1, question: START, draft: "", saveable: true, at: iso(NOW) },
    ]);
  }));

void test("a run that ended asks nothing", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder);
    await atTime(folder, NOW, endRun(fill, "ended"));
    const late = await failure(folder, askQuestion(fill, { question: WHY }));
    assert.ok(late instanceof RunEnded);
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), []);
  }));

void test("a field filled with the person's answer counts as answered, and with a saved answer as saved where it asks that question", () =>
  inFolder(async (folder) => {
    const first = await asking(folder, { question: START }, { question: WHY });
    await replySaving(folder, first.application, 1, "From 1 March");
    await reply(folder, first.application, 2, "Maps couriers read.");
    const typing = await atTime(folder, NOW + MINUTE, startRun(first.application, "codex"));
    const typed = [
      { field: "Start date", value: "From 1 March" },
      { field: "Why Kestrel Maps?", value: " maps couriers READ. " },
    ];
    for (const filled of typed) await atTime(folder, NOW + MINUTE, keepFilled(typing, filled));
    const at = iso(NOW + MINUTE);
    assert.deepEqual(await lastEvents(folder, first.application, 2), [
      { kind: "filled", field: "Start date", from: "answered", at },
      { kind: "filled", field: "Why Kestrel Maps?", from: "answered", at },
    ]);
    // A field whose name is not the saved answer's question takes no credit for it (finding 15).
    const second = await asking(folder);
    const values = [
      { field: "Start date", value: "from 1 march" },
      { field: `${START} *`, value: "from 1 march" },
    ];
    for (const value of values) await atTime(folder, NOW + MINUTE, keepFilled(second.fill, value));
    assert.deepEqual(await lastEvents(folder, second.application, 2), [
      { kind: "filled", field: "Start date", from: "other", at },
      { kind: "filled", field: `${START} *`, from: "saved", at },
    ]);
  }));

void test("whether the application's latest run asked a question, answered or not", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder);
    assert.equal(await inStore(folder, lastRunAsked(application)), false);
    await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
    await reply(folder, application, 1, "Maps couriers read.");
    assert.equal(await inStore(folder, lastRunAsked(application)), true);
    await atTime(folder, NOW, endRun(fill, "ended"));
    await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    assert.equal(await inStore(folder, lastRunAsked(application)), false);
  }));

void test("an answer is saved in the application's language, and a yes in the app's own words", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, undefined, "de");
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: START }));
    await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
    await atTime(folder, NOW, askQuestion(fill, { question: BANK }, true));
    await replySaving(folder, application, 1, "Ab dem 1. März");
    await replySaving(folder, application, 2, "لأنني أحب الخرائط");
    const yes = { number: 3, choice: "yes" as const, words: WORDS, save: true };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, yes));
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer, language }) => [answer, language]),
      [
        ["Ab dem 1. März", "de"],
        ["لأنني أحب الخرائط", "ar"],
        ["Yes", "en"],
      ],
    );
  }));

void test("a draft put in the form's language keeps the saved answer it came from beside it", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: START });
    await replySaving(folder, application, 1, "من أول مارس");
    const [saved] = await inStore(folder, savedAnswers);
    if (saved === undefined) throw new Error("The answer was not saved.");
    const ask = { question: "Your start date", draft: "From 1 March", fromSaved: saved.id };
    await atTime(folder, NOW, askQuestion(fill, ask));
    const [waiting] = await inStore(folder, waitingQuestions(application));
    assert.equal(waiting?.draft, "From 1 March");
    assert.deepEqual(waiting.original, { text: "من أول مارس", language: "ar" });
    // The person's yes to the draft saves it under the form's words, and the first answer stays.
    await replySaving(folder, application, 2, "From 1 March");
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer, language }) => [answer, language]),
      [
        ["من أول مارس", "ar"],
        ["From 1 March", "en"],
      ],
    );
  }));

void test("a draft from a saved answer that is gone is refused, and asks nothing", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder);
    const ask = { question: START, draft: "From 1 March", fromSaved: 41 };
    const refused = await failure(folder, askQuestion(fill, ask));
    assert.ok(refused instanceof NoSuchSavedAnswer);
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), []);
  }));
