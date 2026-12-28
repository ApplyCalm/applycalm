// What the page says of one answer that went to several forms: those with the same result share a
// line, and one that failed has its own, with its way to try again.
import type { AfterAnswer, AnswerCame, FormCame } from "./use-shared-answers.ts";

/** What a line says: what the agent does with the form, or why it has no answer. */
export type Result = AfterAnswer | Exclude<AnswerCame["how"], "kept">;

export interface ResultLine {
  readonly result: Result;
  readonly forms: readonly [FormCame, ...FormCame[]];
}

/** The lines for `forms`, the first result first. `next` gives what the agent does with each now. */
export function resultLines(
  forms: readonly FormCame[],
  next: (after: AfterAnswer, application: string) => AfterAnswer,
): readonly ResultLine[] {
  const result = ({ came, row }: FormCame): Result =>
    came.how === "kept" ? next(came.next, row.id) : came.how;
  const lines = Map.groupBy(forms, (form) =>
    form.came.how === "failed" ? `failed ${form.ask.application}` : result(form),
  );
  return [...lines.values()].flatMap(([first, ...rest]): ResultLine[] =>
    first === undefined ? [] : [{ result: result(first), forms: [first, ...rest] }],
  );
}

/** Whether the person may want to look at the form: it asks more, or it did not take the answer. */
export const leadsThere = (result: Result): boolean =>
  result === "more" || result === "already" || result === "gone" || result === "unread";
