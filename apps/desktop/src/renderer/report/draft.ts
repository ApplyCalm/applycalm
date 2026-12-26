// The report as the person writes it, and the text their browser gets.
import type { ProblemCheck, ProblemReport } from "../../shared/problem-report.ts";

export interface ReportDraft {
  readonly title: string;
  readonly happened: string;
  readonly expected: string;
  /** Undefined until the person changes the details, so they stay those of now. */
  readonly details: string | undefined;
}
type Parts = Record<"happened" | "expected" | "details", string>;

export const NO_REPORT: ReportDraft = {
  title: "",
  happened: "",
  expected: "",
  details: undefined,
};

/** `text` as a block GitHub shows as it is. Its marks are longer than any inside it. */
function block(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((marks) => marks.length));
  const marks = "`".repeat(longest + 1);
  return `${marks}text\n${text}\n${marks}`;
}

/** The report's text, each part under the words its field has. An empty part is left out. */
export function bodyOf({ happened, expected, details }: Parts, headings: Parts): string {
  const technical = details.trimEnd();
  return [
    [headings.happened, happened.trim()],
    [headings.expected, expected.trim()],
    [headings.details, technical === "" ? "" : block(technical)],
  ]
    .filter(([, text]) => text !== "")
    .map(([heading, text]) => `### ${heading}\n\n${text}`)
    .join("\n\n");
}

export const reportOf = (draft: ReportDraft, headings: Parts): ProblemReport => ({
  title: draft.title.trim(),
  body: bodyOf({ ...draft, details: draft.details ?? "" }, headings),
});

/** Whether `fresh` says something of the report that the person has not read in `shown`. */
export const tellsMore = (fresh: ProblemCheck, shown: ProblemCheck | undefined): boolean =>
  (!fresh.whole && shown?.whole !== false) ||
  (!fresh.knewPerson && shown?.knewPerson !== false) ||
  fresh.mayHold.some((kind) => shown?.mayHold.includes(kind) !== true);
