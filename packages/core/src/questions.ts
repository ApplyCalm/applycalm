// The questions the agent asks the person while it fills (PRD, Journey B step 7), the person's
// answers, and the answers they save for later applications (ARCHITECTURE §6.2, qa_memory). A
// question answers at once and waits on the person, as the site card does. Claude chose these
// while the owner was away (PROGRESS, Questions 14).
import { Clock, Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { answerFiles, knownKind } from "./answer-files.ts";
import { applicationLanguage } from "./applications.ts";
import { canonicalCode, LanguageCode, languageIn, languageOf, mayBeIn } from "./languages.ts";
import type { NewRunEvent, RunEvent } from "./run-events.ts";
import { byHand, needsHandBack, type ShownRun } from "./page-waits.ts";
import {
  append,
  atWork,
  changeStatus,
  rewriteEvents,
  runsOf,
  type StoredRun,
  waitingAsk,
} from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** A value as it is compared: its words in lower case, with single spaces. */
export const plainOf = (value: string) =>
  value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/** A question the agent asks (ac_ask_user), one object as MCP takes a tool's parameters. */
export const QuestionAsk = Schema.Struct({
  question: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1000)),
  /** An answer the agent drafted from the profile, which the person edits. */
  draft: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(4000))),
  /** The code of the language `draft` is in, which only its writer knows. */
  draftLanguage: Schema.optionalKey(LanguageCode),
  /** What the form offers for a field that takes one of a short list, which the person picks from. */
  options: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(300))).check(
      Schema.isMaxLength(12),
    ),
  ),
  /** The saved answer `draft` puts in the form's language, which the card shows beside it. */
  fromSaved: Schema.optionalKey(Schema.Int),
  /** False for a question about this job only, whose answer the person may not save. */
  saveable: Schema.optionalKey(Schema.Boolean),
  optionalDemographic: Schema.optionalKey(Schema.Boolean),
});
export type QuestionAsk = typeof QuestionAsk.Type;

/** The application already has this question, which waits on the person. */
export class AlreadyAsked extends Data.TaggedError("AlreadyAsked")<{ readonly number: number }> {}

/** The person already answered this question for the application, with `answer`. */
export class AlreadyAnswered extends Data.TaggedError("AlreadyAnswered")<{
  readonly answer: string;
}> {}

export class LeftBlank extends Data.TaggedError("LeftBlank")<{ readonly number: number }> {}

export class BlankNotAllowed extends Data.TaggedError("BlankNotAllowed")<{
  readonly number: number;
}> {}

/** The agent looked up no saved answer with this id, or the person changed or removed it since. */
export class NoSuchSavedAnswer extends Data.TaggedError("NoSuchSavedAnswer")<{
  readonly id: number;
}> {}

export class NoSuchQuestion extends Data.TaggedError("NoSuchQuestion")<{
  readonly number: number;
}> {}

/** The question takes only Yes or No, and the answer gave words. */
export class YesOrNoOnly extends Data.TaggedError("YesOrNoOnly")<{ readonly number: number }> {}

/** The question takes words, and the answer gave a Yes or a No. */
export class WordsOnly extends Data.TaggedError("WordsOnly")<{ readonly number: number }> {}

/** The person answered the question already, as from a card left from before. */
export class QuestionAnswered extends Data.TaggedError("QuestionAnswered")<{
  readonly number: number;
}> {}

/** Whether `event` asks what a later turn of the fill goes on from: a question or a frame's card. */
const asksInFill = (event: RunEvent) =>
  event.kind === "question" || (event.kind === "site" && event.framed === true);

type Asked = Extract<RunEvent, { kind: "question" }>;
type Answer = Extract<RunEvent, { kind: "answer" }>;

/** A refused button or a late takeover can leave a clean run end and no handoff in the feed. */
export const pauseQuestions = (
  application: number,
  id: number,
  reason: "person" | "held" = "person",
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const pause = Effect.gen(function* () {
      const run = (yield* runsOf(application)).at(-1);
      if (run?.id !== id || !run.events.some(asksInFill)) return;
      // An answer may have arrived before the turn saved its stop reason.
      yield* changeStatus(application, "needs_you", ["in_progress"]);
      // The mark is for any build to read, so only events this build can show count here.
      if (reason === "held" || needsHandBack({ events: run.events })) return;
      yield* rewriteEvents(id, (event) =>
        asksInFill(event) ? { ...event, needsHandBack: true } : event,
      );
    });
    yield* sql.withTransaction(pause);
  });

/** A question of an application, the run that asked it, and the person's answer once given. */
interface Question {
  readonly run: number;
  readonly asked: Asked;
  readonly answer: Answer | undefined;
}

/** The questions of `runs`, in the order they were asked. */
function questionsIn(runs: readonly StoredRun[]) {
  const events = runs.flatMap((run) => run.events.map((event) => ({ run: run.id, event })));
  const answers = new Map<number, Answer>();
  for (const { event } of events) if (event.kind === "answer") answers.set(event.number, event);
  return events.flatMap(({ run, event }): Question[] =>
    event.kind === "question" ? [{ run, asked: event, answer: answers.get(event.number) }] : [],
  );
}

/** The questions of `application` that wait on the person, the first first. By hand, none does. */
export const waitingQuestions = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    if (byHand(runs)) return [];
    return questionsIn(runs).flatMap(({ asked, answer }) => (answer === undefined ? [asked] : []));
  });

/** Every question `application` asked, answered or not. */
export const askedBy = (application: number) =>
  Effect.map(runsOf(application), (runs) => questionsIn(runs).map(({ asked }) => asked.question));

/** The person's answers in `runs`, each with its question, in the order they were asked. */
export const answersIn = (runs: readonly StoredRun[]) =>
  questionsIn(runs).flatMap(({ asked, answer }) =>
    answer === undefined || "blank" in answer
      ? []
      : [{ question: asked.question, answer: answer.text }],
  );

/** The person's answers for `application`, as `answersIn` gives them. */
export const givenAnswers = (application: number) => Effect.map(runsOf(application), answersIn);

/** Only the fill turn needs to know which fields the person chose to leave alone. */
export type ToldAnswer =
  | { readonly question: string; readonly blank: true }
  | { readonly question: string; readonly answer: string; readonly files?: readonly string[] };
export const toldAnswers = (application: number) =>
  Effect.gen(function* () {
    const attached = (yield* answerFiles(application)).filter(({ kind }) => knownKind(kind));
    return questionsIn(yield* runsOf(application)).flatMap(({ asked, answer }): ToldAnswer[] => {
      if (answer === undefined) return [];
      if ("blank" in answer) return [{ question: asked.question, blank: true }];
      const files = attached
        .filter(({ question }) => question === asked.number)
        .map(({ name }) => name);
      const given = { question: asked.question, answer: answer.text };
      return [files.length === 0 ? given : { ...given, files }];
    });
  });

/** Only a question or a frame's card whose answer can resume the latest fill counts (job-next.ts). */
export const lastRunAsked = (application: number) =>
  Effect.map(runsOf(application), (runs) => {
    const run = runs.at(-1);
    return (run?.events ?? []).some(asksInFill) && !needsHandBack(run);
  });

/** The application of run `id`, which is at work. */
export const applicationOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ application: number }>`
      SELECT application_id AS application FROM agent_runs WHERE id = ${id}
    `;
    return rows[0]?.application ?? (yield* Effect.die(new Error(`Run ${id} has no application.`)));
  });

/** The saved answers a run's agent was given, as it read them, by their ids. */
export type SeenAnswers = ReadonlyMap<number, Pick<SavedAnswer, "question" | "answer">>;

/** Saved answer `id`, which a draft came from, as its card shows it, while it is as `seen`. */
const originalOf = (id: number, seen: SeenAnswers) =>
  Effect.gen(function* () {
    const read = seen.get(id);
    const kept = (yield* savedAnswers).find((saved) => saved.id === id);
    if (kept === undefined || kept.question !== read?.question || kept.answer !== read.answer)
      return yield* new NoSuchSavedAnswer({ id });
    return { text: kept.answer, language: kept.language };
  });

// An older build can leave gaps when it counts a blank decision as a hidden event.
// An answer can also be readable when its question is hidden, so reserve its number too.
function nextQuestionNumber(runs: readonly ShownRun[]): number {
  let count = 0;
  let highest = 0;
  for (const { events, hidden } of runs) {
    count += hidden ?? 0;
    for (const event of events) {
      if (event.kind === "question") count += 1;
      if (event.kind === "question" || event.kind === "answer")
        highest = Math.max(highest, event.number);
    }
  }
  return Math.max(count, highest) + 1;
}

/**
 * Asks the person `question` for run `id`'s application, and answers with its number there. The
 * application waits on the person. A question the application has already is refused. A question
 * that takes only Yes or No (`yesNo`) keeps no draft and no options, as its card shows none
 * (Question 79). A draft may come only from a saved answer the agent was given (`seen`).
 */
export const askQuestion = (
  id: number,
  {
    question,
    draft,
    draftLanguage,
    options = [],
    saveable,
    fromSaved,
    optionalDemographic,
  }: QuestionAsk,
  yesNo = false,
  seen: SeenAnswers = new Map(),
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const asking = Effect.gen(function* () {
      const application = yield* atWork(id);
      const runs = yield* runsOf(application);
      const same = questionsIn(runs).find(
        (each) => plainOf(each.asked.question) === plainOf(question),
      );
      if (same?.answer !== undefined) {
        if ("blank" in same.answer) return yield* new LeftBlank({ number: same.asked.number });
        return yield* new AlreadyAnswered({ answer: same.answer.text });
      }
      if (same !== undefined) return yield* new AlreadyAsked({ number: same.asked.number });
      const number = nextQuestionNumber(runs);
      const original = fromSaved === undefined ? undefined : yield* originalOf(fromSaved, seen);
      const noDraft = yesNo || (optionalDemographic && original === undefined);
      const event: NewRunEvent = {
        kind: "question",
        number,
        question,
        draft: noDraft ? "" : (draft ?? ""),
        saveable: saveable ?? true,
        ...(yesNo ? { yesNo } : {}),
        ...(!yesNo && optionalDemographic ? { optionalDemographic } : {}),
        ...(noDraft || draftLanguage === undefined
          ? {}
          : { draftLanguage: canonicalCode(draftLanguage) }),
        ...(yesNo || original === undefined ? {} : { original }),
        ...(yesNo || options.length === 0 ? {} : { options: [...new Set(options)] }),
        at: happened,
      };
      yield* append(id, [event]);
      yield* changeStatus(application, "needs_you");
      return number;
    });
    return yield* sql.withTransaction(asking);
  });

/** What a saved answer keeps: its words, and the language they are in. */
interface KeptAnswer {
  readonly text: string;
  readonly language: string;
}

/** The columns `answer` fills: its language by its letters, as older builds read it, and its code. */
export const answerColumns = ({ text, language }: KeptAnswer, at: string) => ({
  answer_text: text,
  language: languageOf(text),
  language_code: language,
  updated_at: at,
});

/**
 * Keeps `answer` to `question` for later applications, in place of an answer saved to it before,
 * under the words it was given to, as what reads it reads the question with it. New words take a
 * new row, so an edit begun in Saved answers under the old words finds no row to change.
 */
const saveAnswer = (question: string, answer: KeptAnswer, at: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number; question: string }>`
      SELECT id, question_canonical AS question FROM qa_memory
    `;
    const same = rows.find((row) => plainOf(row.question) === plainOf(question));
    const kept = answerColumns(answer, at);
    if (same?.question === question) {
      yield* sql`UPDATE qa_memory SET ${sql.update(kept)} WHERE id = ${same.id}`;
      return;
    }
    // A late edit can still name a deleted answer, even when the new row replaces another spelling.
    const next = SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: () => sql`
        UPDATE saved_answer_ids SET last_id = 1 + MAX(last_id, (SELECT COALESCE(MAX(id), 0) FROM qa_memory))
        RETURNING last_id AS id
      `,
    });
    const { id } = yield* next(undefined);
    if (same !== undefined) {
      yield* sql`
        INSERT INTO qa_memory (id, question_canonical, question_variants_json, category, auto_fill,
          answer_text, language, language_code, updated_at)
        SELECT ${id}, ${question}, question_variants_json, category, auto_fill, ${kept.answer_text},
          ${kept.language}, ${kept.language_code}, ${kept.updated_at}
        FROM qa_memory WHERE id = ${same.id}
      `;
      yield* sql`DELETE FROM qa_memory WHERE id = ${same.id}`;
      return;
    }
    const row = {
      id,
      question_canonical: question,
      question_variants_json: "[]",
      category: "custom",
      auto_fill: 1,
      ...kept,
    };
    yield* sql`INSERT INTO qa_memory ${sql.insert(row)}`;
  });

/** The words a Yes and a No are kept as, in each language a question may be in. */
export type ChoiceWords = Readonly<Record<"en" | "ar", Readonly<Record<"yes" | "no", string>>>>;

/** The person's own words to question `number`, and whether they asked to save them. */
export interface WrittenAnswer {
  readonly number: number;
  readonly text: string;
  readonly save: boolean;
}

type AnswerWithWords =
  | WrittenAnswer
  | {
      readonly number: number;
      readonly choice: "yes" | "no";
      readonly words: ChoiceWords;
      readonly save: boolean;
    };

export type GivenAnswer = AnswerWithWords | { readonly number: number; readonly blank: true };

/** Question `number` of `questions`, while it waits on the person. */
const waitingOne = (questions: readonly Question[], number: number) => {
  const found = questions.find((question) => question.asked.number === number);
  if (found === undefined) return Effect.fail(new NoSuchQuestion({ number }));
  if (found.answer !== undefined) return Effect.fail(new QuestionAnswered({ number }));
  return Effect.succeed(found);
};

// A held question opens with "Do you have" or "هل لديك", after a list's mark at most, so a Yes or a
// No takes the language of its first such opening: a form may mark an English question in Arabic,
// as "Do you have a passport (مطلوب)?", and an Arabic one may name its thing in English.
const OPENING =
  /(?<!\p{L}\p{M}*)(?:(?:do|does|did|will|would|have) you|(ه[\p{M}ـ]*ل[\p{M}ـ]*))(?!\p{L})/iu;
// Read as the bridge read it held, with one form of each letter and no invisible mark.
const opensArabic = (text: string): boolean =>
  OPENING.exec(text.normalize("NFKC").replaceAll(/\p{Cf}/gu, ""))?.[1] !== undefined;

/**
 * The words `given` answers `asked` with: a choice in the words of the language the question
 * opens in, for a question that takes only Yes or No, else the person's own words.
 * Either kind of answer to the other kind of question is refused.
 */
const answerText = (asked: Asked, given: AnswerWithWords) => {
  const { number } = given;
  if ("choice" in given)
    return asked.yesNo === true
      ? Effect.succeed(given.words[opensArabic(asked.question) ? "ar" : "en"][given.choice])
      : Effect.fail(new WordsOnly({ number }));
  return asked.yesNo === true
    ? Effect.fail(new YesOrNoOnly({ number }))
    : Effect.succeed(given.text);
};

/**
 * The language of the answer `text` to `asked` of `application`: a Yes or a No is in the app's own
 * words, a draft sent as the agent wrote it is in the language the agent gave with it, and any other
 * words are in the one their letters settle, if any (Next 377).
 */
const answerLanguage = (application: number, asked: Asked, given: AnswerWithWords, text: string) =>
  Effect.map(applicationLanguage(application), (language) => {
    if ("choice" in given) return languageOf(text);
    const { draft, draftLanguage } = asked;
    const drafted = draftLanguage !== undefined && text.trim() === draft.trim();
    return drafted && mayBeIn(text, draftLanguage) ? draftLanguage : languageIn(text, language);
  });

/**
 * Keeps the person's answer to question `number` of `application`, and saves it for later
 * applications when they asked and the question allows it. A paused job still needs Hand back.
 */
export const answerQuestion = (application: number, given: GivenAnswer) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const answering = Effect.gen(function* () {
      const questions = questionsIn(yield* runsOf(application));
      const { number } = given;
      const found = yield* waitingOne(questions, number);
      if ("blank" in given) {
        if (!found.asked.optionalDemographic || found.asked.yesNo)
          yield* new BlankNotAllowed({ number });
        yield* append(found.run, [
          { kind: "answer", number, blank: true, saved: false, at: happened },
        ]);
      } else {
        const text = yield* answerText(found.asked, given);
        const saved = given.save && found.asked.saveable;
        if (saved) {
          const language = yield* answerLanguage(application, found.asked, given, text);
          yield* saveAnswer(found.asked.question, { text, language }, happened);
        }
        yield* append(found.run, [{ kind: "answer", number, text, saved, at: happened }]);
      }
      if (questions.every((question) => question === found || question.answer !== undefined)) {
        const runs = yield* runsOf(application);
        const latest = runs.at(-1);
        const asks = (yield* waitingAsk(application)) !== undefined;
        // An answer sent as the person took the portal by hand is kept, and starts nothing.
        if (!asks && !needsHandBack(latest) && !byHand(runs))
          yield* changeStatus(application, "in_progress");
      }
    });
    yield* sql.withTransaction(answering);
  });

const SavedAnswer = Schema.Struct({
  id: Schema.Int,
  question: Schema.String,
  answer: Schema.String,
  language: Schema.String,
});
export type SavedAnswer = typeof SavedAnswer.Type;

/** The answers the person saved that the agent may type without asking, the first first. */
export const savedAnswers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: SavedAnswer,
    execute: () => sql`
      SELECT id, question_canonical AS question, answer_text AS answer,
        COALESCE(language_code, language) AS language
      FROM qa_memory WHERE auto_fill = 1 ORDER BY id
    `,
  });
  return yield* findAll(undefined);
});
