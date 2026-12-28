// What the page says of one answer that went to several forms: those with the same result share a
// line, and one that failed has its own, with its way to try again.
import type { AfterAnswer, AnswerCame, FormCame } from "./use-shared-answers.ts";

/** What a line says: what the agent does with the form, or why it has no answer. */
export type Result = AfterAnswer | Exclude<AnswerCame["how"], "kept"> | "aside";

export interface ResultLine {
  readonly result: Result;
  readonly forms: readonly [FormCame, ...FormCame[]];
}

/** What is known of an application by now. */
interface Now {
  /** What the agent does with it. */
  readonly next: (after: AfterAnswer, application: string) => AfterAnswer;
  /** The person put it aside, so no card of the page shows what would go out. */
  readonly aside: (application: string) => boolean;
}

/** The lines for `forms`, the first result first. */
export function resultLines(
  forms: readonly FormCame[],
  { next, aside }: Now,
): readonly ResultLine[] {
  const result = ({ came, row }: FormCame): Result => {
    if (came.how === "kept") return next(came.next, row.id);
    return came.how === "failed" && aside(row.id) ? "aside" : came.how;
  };
  const lines = Map.groupBy(forms, (form) =>
    form.came.how === "failed" ? `failed ${form.ask.application}` : result(form),
  );
  return [...lines.values()].flatMap(([first, ...rest]): ResultLine[] =>
    first === undefined ? [] : [{ result: result(first), forms: [first, ...rest] }],
  );
}

/** Whether the person may want to look at the form: it asks more, or it did not take the answer. */
export const leadsThere = (result: Result): boolean =>
  ["more", "already", "gone", "unread", "aside"].includes(result);
