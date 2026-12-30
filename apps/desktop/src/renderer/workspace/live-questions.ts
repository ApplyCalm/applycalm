// The question cards in the live Workspace (PRD, Journey B step 7, and Questions 15): the card of
// each question the agent asked, settled by the person's answer, and whether one still waits.
import { byHand } from "@applycalm/core/page-waits";
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

type Asked = Extract<FeedEvent, { kind: "question" }>;
type Answer = Extract<FeedEvent, { kind: "answer" }>;

/** The card of a question the agent asked, which waits on the person's answer. */
export const questionCard = (event: Asked): FeedItem => ({
  kind: "question",
  at: new Date(event.at),
  number: event.number,
  question: event.question,
  draft: event.draft,
  saved: false,
  ...(event.saveable ? {} : { saveable: false as const }),
  ...(event.yesNo === true ? { yesNo: true as const } : {}),
  ...(event.optionalDemographic ? { optionalDemographic: event.optionalDemographic } : {}),
  ...(event.original === undefined ? {} : { original: event.original }),
  ...(event.options === undefined ? {} : { options: event.options }),
});

/** The person's answer settles its card: their words, when they sent them, and whether saved. */
export const answeredCard = (items: readonly FeedItem[], event: Answer): FeedItem[] =>
  items.map((item) => {
    if (item.kind !== "question" || item.number !== event.number) return item;
    // An older build can miss a blank decision and record a later answer to the same question.
    const { blank: _previous, ...question } = item;
    const settled = { ...question, sentAt: new Date(event.at), saved: event.saved };
    return "blank" in event
      ? { ...settled, draft: "", blank: event.blank }
      : { ...settled, draft: event.text };
  });

/** Gives each answered card the files that went with its answer. */
export const withAnswerFiles = (
  items: readonly FeedItem[],
  answers: JobView["answerFiles"] = [],
): FeedItem[] =>
  items.map((item) => {
    if (item.kind !== "question") return item;
    const files = answers.find(({ question }) => question === item.number);
    return files === undefined ? item : { ...item, files };
  });

/** The questions that wait on the person's answer. None does while they fill the form by hand. */
export function unansweredQuestions(view: JobView): ReadonlySet<number> {
  if (byHand(view.runs)) return new Set();
  const events = view.runs.flatMap((run) => run.events);
  const answered = new Set(
    events.flatMap((event) => (event.kind === "answer" ? [event.number] : [])),
  );
  return new Set(
    events.flatMap((event) =>
      event.kind === "question" && !answered.has(event.number) ? [event.number] : [],
    ),
  );
}
