// The tools for what the form asks that the profile does not answer (PRD, Journey B step 7, and
// ARCHITECTURE §3.6): the person's saved answers, and a question card. A change here is the
// owner's to read line by line (AGENTS.md, rule 28). Claude chose their words while the owner was
// away (PROGRESS, Questions 15).
import {
  AlreadyAnswered,
  AlreadyAsked,
  askQuestion,
  LeftBlank,
  NoSuchSavedAnswer,
  QuestionAsk,
  type SavedAnswer,
  savedAnswers,
} from "@applycalm/core/questions";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";
import { LONG_RESULT } from "./long-result.ts";
import type { Refusal } from "./person-only.ts";
import { askRead, savedForAgent, stillSaved } from "./person-reader.ts";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const QaLookup = Tool.make("ac_qa_lookup", {
  description:
    "Search the answers the person saved for questions forms ask again and again, such as when they can start or whether they need a visa. Matches any word of the question in a saved question, the one with the most words first, each with its answer and its language as a code, such as en or ar, or und when ApplyCalm does not know it. An empty question lists every saved answer. Type a saved answer only when it answers the form's question as it is asked, in the form's language. One in another language, or in und, goes to ac_ask_user as the draft, in the form's language, with its id as fromSaved, whatever language you read it as.",
  parameters: Schema.Struct({ question: Schema.String.check(Schema.isMaxLength(1000)) }),
  success: Schema.Struct({
    answers: Schema.Array(
      Schema.Struct({
        id: Schema.Int,
        question: Schema.String,
        answer: Schema.String,
        language: Schema.String,
      }),
    ),
  }),
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Meta, LONG_RESULT);

// It changes the application, so it is not read-only. The person answers on the card.
const AskUser = Tool.make("ac_ask_user", {
  description:
    "Ask in the form's own words. For a demographic or equal opportunity question, check ac_qa_lookup first, even when the profile suggests an answer. Use a saved answer that fits the question and the form's language. Otherwise ask without guessing. Set optionalDemographic to true only when the form makes that disclosure optional. Give only the form's own options. ApplyCalm offers Leave blank separately. Give no demographic draft except a translation of a saved answer. For other questions, ask only when the profile and saved answers leave the question open. Give a draft answer in the form's language when the profile and experience hold what it needs, inventing nothing, or give none. Give the code of the language the draft is written in as draftLanguage, such as de or pt-BR, so a saved answer keeps its language. When the draft is a saved answer put in the form's language, give that answer's id as fromSaved: the person sees the answer they saved beside your draft. When the field takes one option of a list of at most 12, give all of them as options, in the form's own words, so the person presses one; they can still type other words. Give no options for a longer list or a field that takes several. Set saveable to false for a question about this job or employer only, such as why the person wants to work there, so its answer is not saved for other applications. Never ask for a government ID, a date of birth, bank details or a password, and write none of their words in a question or a draft, even in passing, as 'a bank' or 'card' and 'number' far apart: those fields are the person's, and you name them in ac_handoff with sensitive_field once no question is left. A question only whether the person holds a thing whose words name none of them, such as 'Do you have a passport?', is asked: the person answers it with Yes or No alone, and sees no draft. ApplyCalm shows the person a card and answers at once. Ask every question the form needs in this turn, then end your turn without ac_handoff: the person's answers start your next turn. Fails on a question the application already has, and tells you whether the person gave an answer to use or chose to leave the field blank.",
  parameters: QuestionAsk,
  success: Schema.Struct({ asked: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const QuestionToolkit = Toolkit.make(QaLookup, AskUser);

const ASKED: { readonly asked: true } = { asked: true };

const PERSON_ONLY =
  "ApplyCalm asks no question whose words name a government ID, a date of birth, bank details or a password, even in passing or whether the person holds one: only the person fills those fields. Ask a question that needs none of them again in other words that name none and still ask what the form asks, and leave one that only such words ask to the person. Go on with the form's other fields. Ask every question still to ask, and end your turn when you asked any this turn. When you asked none, call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";
const DRAFT_ONLY =
  "ApplyCalm shows no draft whose words name a government ID, a date of birth, bank details or a password, even in passing: only the person fills those fields. Ask this question again with a draft that leaves out those words, or with no draft. Ask every question still to ask, and end your turn when you asked any this turn.";
const OPTIONS_ONLY =
  "ApplyCalm shows no option whose words name a government ID, a date of birth, bank details or a password, that holds a character no reader sees, or that is too long to read. Ask this question again with no options. Ask every question still to ask, and end your turn when you asked any this turn.";
const TOO_LONG =
  "ApplyCalm reads no question or draft with so many parts, brackets or marks. Ask this question again in plain words, with a shorter draft or no draft. Ask every question still to ask, and end your turn when you asked any this turn.";
const ODD =
  "ApplyCalm asks no question and shows no draft that holds a character no reader sees, such as a zero-width space, a mark of direction or a control, or an odd mark or letter, such as an Arabic digit, sign or tatweel inside or beside an English word, a Cyrillic or Greek letter inside a Latin word, any word whose letters come from two scripts, a phonetic letter or a mark of the Quran's: the person could read its words one way and ApplyCalm another. Ask this question again in plain characters. Ask every question still to ask, and end your turn when you asked any this turn.";
const REFUSALS: Record<Refusal, string> = {
  question: PERSON_ONLY,
  draft: DRAFT_ONLY,
  options: OPTIONS_ONLY,
  odd: ODD,
  long: TOO_LONG,
};

const WAITING =
  "The person has not answered this question yet. End your turn: their answer starts the next one.";
const NOT_SAVED =
  "The id you gave as fromSaved is of no saved answer ac_qa_lookup gave you in this turn, or the person changed or removed that answer since. Look it up again with ac_qa_lookup, then ask this question again with a draft of what it says now, or without fromSaved.";
const answered = (answer: string) =>
  `The person answered this question already: ${JSON.stringify(answer)}. Type that answer into its field.`;

/** A refusal the agent can act on, in words for it. Any other failure, such as a lost run, is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof AlreadyAsked) return Effect.fail({ message: WAITING });
  if (error instanceof LeftBlank)
    return Effect.fail({
      message:
        "The person chose to leave this field blank. Do not ask again, type or select anything for it.",
    });
  if (error instanceof AlreadyAnswered) return Effect.fail({ message: answered(error.answer) });
  if (error instanceof NoSuchSavedAnswer) return Effect.fail({ message: NOT_SAVED });
  return Effect.die(error);
};

const folded = (text: string): string => text.normalize("NFKC").toLocaleLowerCase();

/** The saved answers whose question holds a word of `query`, most words first, else in saved order. */
export function lookup(saved: readonly SavedAnswer[], query: string): SavedAnswer[] {
  const words = folded(query)
    .split(/\s+/)
    .filter((word) => word !== "");
  if (words.length === 0) return [...saved];
  return saved
    .map((answer) => {
      const question = folded(answer.question);
      return { answer, score: words.filter((word) => question.includes(word)).length };
    })
    .filter((found) => found.score > 0)
    .toSorted((a, b) => b.score - a.score)
    .map((found) => found.answer);
}

/**
 * The handlers for run `run`, on the SQLite file the server opened. Once a question is kept it
 * calls `asked`, so the app shows the card while the agent's turn ends.
 */
export const questionHandlers = (run: number, asked: () => void) =>
  QuestionToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const seen = new Map<number, SavedAnswer>();
      return {
        ac_qa_lookup: ({ question }) =>
          Effect.gen(function* () {
            const found = lookup(yield* savedAnswers, question);
            // A call Codex drops, or the server's stop, ends the read, so the next waits for none.
            const handed = yield* Effect.promise((signal) => savedForAgent(found, signal));
            // An answer the person removed or changed while the reader read is not handed on.
            const answers = stillSaved(handed, lookup(yield* savedAnswers, question));
            for (const answer of answers) seen.set(answer.id, answer);
            return { answers };
          }).pipe(Effect.provideService(SqlClient.SqlClient, sql), Effect.orDie),
        ac_ask_user: (question) =>
          Effect.promise((signal) => askRead(question, signal)).pipe(
            Effect.flatMap(({ refusal: refused, yesNo }) =>
              refused === undefined
                ? askQuestion(run, question, yesNo, seen).pipe(
                    Effect.provideService(SqlClient.SqlClient, sql),
                    Effect.tap(() => Effect.sync(asked)),
                    Effect.as(ASKED),
                    Effect.catch(refusal),
                  )
                : Effect.fail({ message: REFUSALS[refused] }),
            ),
          ),
      };
    }),
  );
