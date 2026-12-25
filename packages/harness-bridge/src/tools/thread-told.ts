// What an agent is told of one of the person's other applications (ARCHITECTURE §3.6): its row, the
// answers it may have, and whether a search finds it. A search matches only what a read gives, so
// it confirms no word a read holds back. A change here is the owner's to read (AGENTS.md, rule 28).
import { ApplicationStatus } from "@applycalm/core/applications";
import type { OtherApplication } from "@applycalm/core/other-applications";
import { normalize, searchedWords } from "@applycalm/core/threads";
import { Schema } from "effect";
import { askRead } from "./person-reader.ts";
import { holdsFilePath, toldText } from "./thread-texts.ts";

const ANSWERS_MOST = 30;
/** The answers after which one search opens no further application, as each read takes time. */
const SEARCH_READS = 100;
/** The characters of questions and answers one read gives. */
const READ_MOST = 12_000;
/** The longest company or role an agent is told, and may propose. */
export const NAME_MOST = 120;
const QUESTION_MOST = 300;
const ANSWER_MOST = 1500;
/** The longest question and draft the reader of a person's own matters takes (core's QuestionAsk). */
const READER_QUESTION = 1000;
const READER_DRAFT = 4000;

const Cut = Schema.optionalKey(Schema.Literal(true));

export const Row = Schema.Struct({
  threadId: Schema.Int,
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
  state: ApplicationStatus,
  postingClosed: Schema.Boolean,
  saved: Schema.String,
  applied: Schema.NullOr(Schema.String),
  changed: Schema.String,
  cut: Cut,
});
type Row = typeof Row.Type;

/** The answers of a read, how many ApplyCalm holds back and how many are over the limit. */
export const ToldAnswers = {
  answers: Schema.Array(
    Schema.Struct({ question: Schema.String, answer: Schema.String, cut: Cut }),
  ),
  leftOut: Schema.Int,
  more: Schema.Int,
};

const CUT: { readonly cut: true } = { cut: true };

const two = (part: number) => String(part).padStart(2, "0");

/** The day of `at` on this computer, as 2026-12-31. */
const dayOf = (at: string): string => {
  const day = new Date(at);
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
};

/** A company or a role, or none when it is not known or may hold a link's secret. */
function nameOf(name: string | null) {
  const { text, cut, unsure } = toldText(name ?? "", NAME_MOST);
  return { name: text === "" || unsure ? null : text, cut: cut || unsure };
}

export function rowOf(application: OtherApplication): Row {
  const { id, status, postingClosed, savedAt, appliedAt, changedAt } = application;
  const company = nameOf(application.company);
  const role = nameOf(application.role);
  return {
    threadId: id,
    company: company.name,
    role: role.name,
    state: status,
    postingClosed,
    saved: dayOf(savedAt),
    applied: appliedAt === null ? null : dayOf(appliedAt),
    changed: dayOf(changedAt),
    ...(company.cut || role.cut ? CUT : {}),
  };
}

interface Given {
  readonly question: string;
  readonly answer: string;
}

/** `text` as the reader of the person's own matters gets it, or none when no agent may have it. */
function readable(text: string, longest: number): string | undefined {
  const { text: line, unsure } = toldText(text, longest);
  return line === "" || unsure || holdsFilePath(text) || holdsFilePath(line) ? undefined : line;
}

/**
 * Whether an agent may be told `given`. The reader that keeps an ID, a birth date, bank details, a
 * password or a code out of a question card reads both its question and the person's own words.
 */
async function tellable(given: Given, signal: AbortSignal): Promise<boolean> {
  const question = readable(given.question, READER_QUESTION - 1);
  const draft = readable(given.answer, READER_DRAFT - 1);
  if (question === undefined || draft === undefined) return false;
  return (await askRead({ question, draft }, signal)).refusal === undefined;
}

/** The answers of `given` an agent may be told, within the limits, and how many it is not told. */
export async function answersFor(given: readonly Given[], signal: AbortSignal) {
  const answers: { question: string; answer: string; cut?: true }[] = [];
  let left = READ_MOST;
  let leftOut = 0;
  for (const [at, one] of given.entries()) {
    if (answers.length === ANSWERS_MOST) return { answers, leftOut, more: given.length - at };
    if (!(await tellable(one, signal))) {
      leftOut += 1;
      continue;
    }
    const question = toldText(one.question, QUESTION_MOST);
    const answer = toldText(one.answer, ANSWER_MOST);
    left -= question.text.length + answer.text.length;
    if (left < 0) return { answers, leftOut, more: given.length - at };
    answers.push({
      question: question.text,
      answer: answer.text,
      ...(question.cut || answer.cut ? CUT : {}),
    });
  }
  return { answers, leftOut, more: 0 };
}

export interface WithAnswers {
  readonly application: OtherApplication;
  readonly answers: readonly Given[];
}

/**
 * The applications of `all` that hold every word of `words` in what a read of them gives, and how
 * many it did not get to, as one search reads a limited number of answers.
 */
export async function matching(all: readonly WithAnswers[], words: string, signal: AbortSignal) {
  const looked = searchedWords(words);
  const holds = ({ application }: WithAnswers, questions: readonly { question: string }[]) => {
    const { company, role } = rowOf(application);
    const text = [company ?? "", role ?? "", ...questions.map(({ question }) => question)];
    const searched = normalize(text.join("\n"));
    return looked.length > 0 && looked.every((word) => searched.includes(word));
  };
  const found: OtherApplication[] = [];
  let reads = 0;
  let unsearched = 0;
  for (const one of all) {
    if (holds(one, [])) {
      found.push(one.application);
      continue;
    }
    // Only an application whose stored questions match has its answers read.
    const asked = one.answers.map(({ question }) => toldText(question, QUESTION_MOST));
    if (
      !holds(
        one,
        asked.map(({ text }) => ({ question: text })),
      )
    )
      continue;
    if (reads >= SEARCH_READS) {
      unsearched += 1;
      continue;
    }
    reads += one.answers.length;
    if (holds(one, (await answersFor(one.answers, signal)).answers)) found.push(one.application);
  }
  return { found, unsearched };
}
