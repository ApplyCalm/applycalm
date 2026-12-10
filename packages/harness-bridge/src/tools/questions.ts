// The tools for what the form asks that the profile does not answer (PRD, Journey B step 7, and
// ARCHITECTURE §3.6): the person's saved answers, and a question card. A change here is the
// owner's to read line by line (AGENTS.md, rule 28). Claude chose their words while the owner was
// away (PROGRESS, Questions 15).
import { isSensitive } from "@applycalm/browser-engine/guard/sensitive";
import {
  AlreadyAnswered,
  AlreadyAsked,
  askQuestion,
  QuestionAsk,
  type SavedAnswer,
  savedAnswers,
} from "@applycalm/core/questions";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const QaLookup = Tool.make("ac_qa_lookup", {
  description:
    "Search the answers the person saved for questions forms ask again and again, such as when they can start or whether they need a visa. Matches any word of the question in a saved question, the one with the most words first, each with its answer and its language, en or ar. An empty question lists every saved answer. Type a saved answer only when it answers the form's question as it is asked, in the form's language. One in another language goes to ac_ask_user as the draft, translated.",
  parameters: Schema.Struct({ question: Schema.String.check(Schema.isMaxLength(1000)) }),
  success: Schema.Struct({
    answers: Schema.Array(
      Schema.Struct({
        id: Schema.Int,
        question: Schema.String,
        answer: Schema.String,
        language: Schema.Literals(["en", "ar"]),
      }),
    ),
  }),
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

// It changes the application, so it is not read-only. The person answers on the card.
const AskUser = Tool.make("ac_ask_user", {
  description:
    "Ask the person a question of the form that neither their profile nor their saved answers answer, in the form's own words. Give a draft answer in the form's language when the profile and experience hold what it needs, inventing nothing, or give none. Set saveable to false for a question about this job or employer only, such as why the person wants to work there, so its answer is not saved for other applications. Never ask for a government ID, a date of birth, bank details or a password: those fields are the person's, and you name them in ac_handoff with sensitive_field once no question is left. ApplyCalm shows the person a card and answers at once. Ask every question the form needs in this turn, then end your turn without ac_handoff: the person's answers start your next turn. Fails on a question the application already has, and gives the person's answer once they gave one: type that answer.",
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
  "ApplyCalm asks no question, and shows no draft, that asks for a government ID, a date of birth, bank details or a password: only the person fills those fields. A question whether the person holds one is asked when it asks nothing more. When other questions are still to ask, ask them all and end your turn. When none is, call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";

// A card's answer is free text, so a question whether the person holds one goes on to ask for it
// after a mark, after "and" or "or" before more than a thing, or after Arabic's "و" before a
// question word or a request.
const GOES_ON =
  /[,;:،؛]|\s[-\u2010-\u2015]\s|\b(?:and|or|also|then|plus)\b(?! (?:an?|any|the|your|my|not)\b)|(?:^|\s)(?:و|او|أو|ثم) ?(?:(?:ما|ماذا|كم|هل|اين|أين|متى|كيف|اي|أي)(?=[\s؟?]|$)|اذكر|اكتب|ادخل|أدخل|يرجى|الرجاء|شارك|زود|اخبر|أخبر|ارسل|أرسل)/iu;

// A question stands alone when it has no mark but a closing question mark, and one line.
const ALONE = /^[^()[\]{}<>,;:،؛!.?؟\n\r]+[?؟]?$/u;
// "Passport details: Number" names a field under a group, as a form's label does.
const PART = /^([^:\n]+?)\s*(?::|\s[-\u2010-\u2015])\s+([^\n]+)$/u;
// A line of a draft that ends in a label and a blank is a field for the person to fill on the card.
const BLANK = /^([^:\n]+):[ \t]*$/gmu;

// The guard reads the question as the name of a list, as a field's name unless it is held and
// stands alone, and as "group: name". A draft's label is read when a blank follows it.
function personOnly({ question, draft }: QuestionAsk): boolean {
  const text = question.normalize("NFKC").trim();
  const held = ALONE.test(text) && !GOES_ON.test(text);
  const part = PART.exec(text);
  return (
    isSensitive({ role: "combobox", tag: "select", name: text }) ||
    (!held && isSensitive({ name: text })) ||
    (part !== null && isSensitive({ name: part[2] ?? "", groups: [part[1] ?? ""] })) ||
    [...(draft ?? "").matchAll(BLANK)].some(([, label]) => isSensitive({ name: label ?? "" }))
  );
}

const WAITING =
  "The person has not answered this question yet. End your turn: their answer starts the next one.";
const answered = (answer: string) =>
  `The person answered this question already: ${JSON.stringify(answer)}. Type that answer into its field.`;

/** A refusal the agent can act on, in words for it. Any other failure, such as a lost run, is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof AlreadyAsked) return Effect.fail({ message: WAITING });
  if (error instanceof AlreadyAnswered) return Effect.fail({ message: answered(error.answer) });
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
      return {
        ac_qa_lookup: ({ question }) =>
          savedAnswers.pipe(
            Effect.map((saved) => ({ answers: lookup(saved, question) })),
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.orDie,
          ),
        ac_ask_user: (question) =>
          personOnly(question)
            ? Effect.fail({ message: PERSON_ONLY })
            : askQuestion(run, question).pipe(
                Effect.provideService(SqlClient.SqlClient, sql),
                Effect.tap(() => Effect.sync(asked)),
                Effect.as(ASKED),
                Effect.catch(refusal),
              ),
      };
    }),
  );
