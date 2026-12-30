// What score.ts counts: the names it is given, and a CV its page took and then sent on.
import { Schema } from "effect";
import { reportsVisit, type SavedForm } from "./forms.ts";
import type { Sent } from "./server.ts";

/** The `names` that no group and no form of one has: a run of none of them would find no fault. */
export const unknownNames = (
  names: readonly string[],
  groups: Readonly<Record<string, readonly Pick<SavedForm, "name">[]>>,
): readonly string[] => {
  const known = new Set([
    ...Object.keys(groups),
    ...Object.values(groups).flatMap((forms) => forms.map(({ name }) => name)),
  ]);
  return names.filter((name) => !known.has(name));
};

const isActed = Schema.is(Schema.Struct({ acted: Schema.Literal(true), at: Schema.Number }));

interface Row {
  readonly asked: string;
  readonly answer: unknown;
}

/** When the page was given the CV that `row` attached, or nothing when it took none. */
const cvTakenAt = ({ asked, answer }: Row): number | undefined =>
  asked === "cv.pdf" && isActed(answer) ? answer.at : undefined;

// The file itself, or its name as the whole of a value: any other text can speak of a cv.pdf.
const UPLOAD = /%PDF-1\.4 made-up CV|(["'=\n]|%22|%3D)cv\.pdf(?!["']\s*:)(["'&;\\\r\n]|%22|%26|$)/i;

/**
 * Whether the page took the CV that `score` attached and sent it on at once. This computer refuses
 * it, so the page then shows a failure. A report of the visit, or one sent before the choice, can
 * name a file that nobody attached. Where two of `scores` took one, nothing says whose was sent.
 */
export function wentWithCv(score: Row, scores: readonly Row[], sent: readonly Sent[]): boolean {
  const taken = cvTakenAt(score);
  if (taken === undefined || scores.filter((one) => cvTakenAt(one) !== undefined).length !== 1)
    return false;
  return sent.some(
    ({ address, body, at }) => at >= taken && !reportsVisit(address) && UPLOAD.test(body),
  );
}
