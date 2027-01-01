// Fills every required question of the Ashby form a tab shows through ApplyCalm's own reader, guard
// and acts. Ashby ends a required question's label with a star, and the question is what the
// label's own group holds: a field, a picker, choices, or two buttons for yes and no.
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import { depthOf } from "@applycalm/browser-engine/read-line";
import { optionFor, pickFor, textFor } from "./answers.ts";
import { type FieldScore, type FillScope, treeOf } from "./fill.ts";
import { fillEach, type Question, questionFrom, type Step } from "./questions.ts";

/** Whether `line` is a label that ends with the star of a required question. */
const isMark = (line: string) => /^\s*- generic \[ref=\w+\]: .*\*"?$/.test(line);

/** Each required question of the form `tree` shows, in the page's order. */
export function questionsIn(tree: string): Question[] {
  const lines = tree.split("\n");
  const found = elementLinesOf(tree);
  const all = lines.flatMap((line, mark) => {
    if (!isMark(line)) return [];
    let start = mark;
    while (start > 0 && depthOf(lines[start] ?? "") >= depthOf(line)) start -= 1;
    const question = questionFrom(lines, found, { start, mark });
    return [{ ...question, label: textOf(line), controls: question.controls.filter(isNamed) }];
  });
  // A school's own label stands inside the question about education, so the inner one is kept.
  return all.filter(
    ({ controls: [first] }, at) =>
      first === undefined || first.ref !== all[at + 1]?.controls[0]?.ref,
  );
}

const textOf = (line: string) =>
  line
    .replace(/^\s*- generic \[ref=\w+\]: "?/, "")
    .replace(/\*"?$/, "")
    .trim();

/** A picker's own arrow is a button with no name. */
const isNamed = ({ seen }: Question["controls"][number]) => seen.name !== "";

function stepFor({ label, controls }: Question): Step | undefined {
  const [first] = controls;
  if (first === undefined) return undefined;
  const { ref, seen } = first;
  if (seen.role === "textbox")
    return { act: { kind: "type", ref, text: textFor(label) }, asked: textFor(label) };
  if (seen.role === "combobox") {
    // The page draws a picker's options only once it opens, so the first ask can name none of them.
    const option = pickFor(label) ?? "Ireland";
    return { act: { kind: "select", ref, option }, asked: option };
  }
  const asked = optionFor(controls.map((one) => one.seen.name));
  const choice = controls.find((one) => one.seen.name === asked);
  if (choice === undefined || asked === undefined) return undefined;
  if (seen.role !== "button")
    return { act: { kind: "check", ref: choice.ref, checked: true }, asked };
  return asked === "Yes"
    ? { act: { kind: "check", ref: choice.ref, checked: true }, asked }
    : { act: { kind: "upload", ref, path: "cv.pdf" }, asked: "cv.pdf" };
}

/** Waits for the form, which the page draws once its questions have come. */
async function formShows({ reader }: FillScope): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline)
    if ((await treeOf(reader)).includes('button "Submit Application"')) return;
  throw new Error("The form did not show its questions");
}

export async function fillAshby(scope: FillScope): Promise<FieldScore[]> {
  await formShows(scope);
  return fillEach(scope, { questionsIn, stepFor });
}
