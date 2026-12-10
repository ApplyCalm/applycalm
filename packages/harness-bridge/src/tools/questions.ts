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
  "ApplyCalm asks no question that asks for a government ID, a date of birth, bank details or a password: only the person fills those fields. A question whether the person holds one is asked when it asks nothing more. Go on with the form's other fields. Ask every question still to ask, and end your turn when you asked any this turn. When you asked none, call ac_handoff with sensitive_field, telling the person which fields are theirs, and end your turn.";
const DRAFT_ONLY =
  "ApplyCalm shows no draft that asks for a government ID, a date of birth, bank details or a password: only the person fills those fields. Ask this question again with a draft that leaves out those parts, or with no draft. Ask every question still to ask, and end your turn when you asked any this turn.";

// The marks a form puts by a label to say it must be filled, which say nothing of the field.
const STATUS =
  /\*|[([{]\s*(?:required|optional|select one|choose one|yes\s*\/\s*no|yes or no|مطلوب|اختياري|إلزامي|الزامي)\s*[)\]}]/giu;

/** The lines of `text`, with a form's marks of need left out and each run of spaces as one. */
const linesOf = (text: string): string[] =>
  text
    .replaceAll(STATUS, " ")
    .split(/\r\n?|[\n\u0085\u2028\u2029]/u)
    .map((line) => line.replaceAll(/\s+/gu, " ").trim())
    .filter((line) => line !== "");

/** The lines of `text` with one form of each letter and no invisible mark. */
const cleanLines = (text: string): string[] =>
  linesOf(text.normalize("NFKC").replaceAll(/\p{Cf}/gu, ""));

/**
 * The lines of `text` as written and as clean, as the guard reads an invisible mark inside a word
 * its own way, which the clean lines lose.
 */
function formsOf(text: string): string[][] {
  const written = linesOf(text);
  const clean = cleanLines(text);
  return written.join("\n") === clean.join("\n") ? [clean] : [clean, written];
}

/** `line` with no mark and no tatweel, so "هل لديك حسابٌ بنكيّ؟" reads as its plain words. */
const plainOf = (line: string): string =>
  line
    .normalize("NFD")
    .replaceAll(/[\p{M}ـ]/gu, "")
    .normalize("NFC");

// A card's answer is free text, so only a question that asks whether the person holds a thing, in
// a few words that ask nothing more, is held: "Do you have a bank account in the UK?".
const WORD = String.raw`(?!(?:and|or|also|then|plus|please|kindly|reply|respond|share|send|give|provide|enter|type|write|tell|state|list|specify|include|attach|upload|confirm|its|it|their|them|which|what|whose|where|when|how|if|so|but|[وف]?(?:ما|ماذا|كم|هل|اين|أين|متى|كيف|اي|أي|اذكر|اكتب|ادخل|أدخل|يرجى|الرجاء|شارك|زود|اخبر|أخبر|ارسل|أرسل|ثم|او|أو|رقمه|رقمها|اسمه|اسمها)|و)(?![\p{L}\p{N}]))[\p{L}\p{N}][\p{L}\p{N}'’-]*`;
const HELD = new RegExp(
  String.raw`^(?:(?:(?:do|does|did|will|would) you (?:currently |already |still )?(?:have|hold|own|possess|carry)|have you (?:got|ever had|ever held|had|held))(?: ${WORD}){1,8}(?: or not)?|هل (?:لديك|عندك|تملك|تمتلك|تحمل)(?: ${WORD}){1,8}(?: (?:أم|ام|أو|او) لا)?) ?[?؟]?$`,
  "iu",
);
// "Passport details: Number" names a field under a group, as a form's label does. The last mark of
// a line parts them, and a mark at the end of the name says nothing of the field.
const PART = /^(.*[^\s:])\s*(?::|\s[-‐-―/]\s)\s*(.*?)[\s?؟!:]*$/u;
const BRACKETED = /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/gu;
// How many lines back a line is read under, as a form's heading stands a few lines above.
const BACK = 8;

/**
 * The group and the name `line` parts into, with and without what it says in brackets, as in
 * "Number (format: 9 digits)", and with and without a dot after the name, as "No." says a number.
 */
function partsOf(line: string): (readonly [string, string])[] {
  const bare = line.replaceAll(BRACKETED, " ").replaceAll(/\s+/gu, " ").trim();
  return [line, bare].flatMap((text) => {
    const [, group, name = ""] = PART.exec(text) ?? [];
    const short = name.replace(/\.+$/u, "");
    return group === undefined
      ? []
      : [...new Set([name, short])].map((each) => [group, each] as const);
  });
}

/** Whether the guard reads `line` as a field only the person fills: under `groups`, or as "group: name". */
const readsSensitive = (line: string, groups: readonly string[] = []): boolean =>
  isSensitive({ name: line, groups }) ||
  partsOf(line).some(
    ([group, name]) => name !== "" && isSensitive({ name, groups: [...groups, group] }),
  );

/** The lines before `at`, as far back as a heading stands. */
const before = (lines: readonly string[], at: number): string[] =>
  lines.slice(Math.max(0, at - BACK), at);

// The guard reads the question as the name of a list, and each line under the lines before it,
// unless the question is held, as a field's name.
function questionAsks(lines: readonly string[], held: boolean): boolean {
  const text = lines.join("\n");
  if (isSensitive({ role: "combobox", tag: "select", name: text })) return true;
  return (
    !held &&
    (isSensitive({ name: text }) ||
      lines.some((line, at) => readsSensitive(line, before(lines, at))))
  );
}

// The draft's labels are each text before a colon, as "1: Number: " holds "1" and "Number", and
// each is read under the question, its lines and the labels before it.
function draftAsks(lines: readonly string[], question: readonly string[]): boolean {
  const labels = lines.flatMap((line) => {
    const parts = line.split(":").map((part) => part.trim());
    return [parts.slice(0, -1).join(": "), ...parts.slice(0, -1)].filter((label) => label !== "");
  });
  const read = new Set<string>();
  return labels.some((label, at) => {
    const groups = [
      ...new Set([
        question.join("\n"),
        ...before(question, question.length),
        ...before(labels, at),
      ]),
    ];
    const key = [label, ...groups].join("\u0000");
    if (read.has(key)) return false;
    read.add(key);
    return readsSensitive(label, groups);
  });
}

// A held question's whole draft is read too, as "Yes. Please also type your IBAN here." asks.
function personOnly({ question, draft }: QuestionAsk): "question" | "draft" | undefined {
  const questions = formsOf(question);
  const [clean = []] = questions;
  const held = clean.length === 1 && HELD.test(plainOf(clean[0] ?? ""));
  if (questions.some((lines) => questionAsks(lines, held))) return "question";
  const drafts = formsOf(draft ?? "");
  const asks = drafts.some(
    (lines) =>
      questions.some((asked) => draftAsks(lines, asked)) ||
      (held && lines.length > 0 && isSensitive({ name: lines.join("\n") })),
  );
  return asks ? "draft" : undefined;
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
        ac_ask_user: (question) => {
          const refused = personOnly(question);
          if (refused !== undefined)
            return Effect.fail({ message: refused === "question" ? PERSON_ONLY : DRAFT_ONLY });
          return askQuestion(run, question).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.tap(() => Effect.sync(asked)),
            Effect.as(ASKED),
            Effect.catch(refusal),
          );
        },
      };
    }),
  );
