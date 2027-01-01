// Fills every required question of the Lever form a tab shows through ApplyCalm's own reader, guard
// and acts. Lever marks a question with ✱ and gives most fields no label, so a question here is the
// list item around its mark. What each field shows is read last, as Lever empties and fills some.
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import { depthOf } from "@applycalm/browser-engine/read-line";
import { optionFor, pickFor, textFor } from "./answers.ts";
import type { FieldScore, FillScope } from "./fill.ts";
import { fillEach, type Question, questionFrom, type Step } from "./questions.ts";

/** The question whose mark is at `mark`: its item, from its first line to the last under it. */
function questionAt(lines: readonly string[], found: readonly ElementLine[], mark: number) {
  let [start, depth] = [mark, depthOf(lines[mark] ?? "")];
  while (start > 0 && !(lines[start] ?? "").trim().startsWith("- listitem")) {
    start -= 1;
    while (start > 0 && depthOf(lines[start] ?? "") >= depth) start -= 1;
    depth = depthOf(lines[start] ?? "");
  }
  return questionFrom(lines, found, { start, mark });
}

function questionsIn(tree: string): Question[] {
  const lines = tree.split("\n");
  const found = elementLinesOf(tree);
  return lines.flatMap((line, at) => (line.endsWith(": ✱") ? [questionAt(lines, found, at)] : []));
}

/** What to do for `question`, and what it then shows, or nothing for one with no field to fill. */
function stepFor({ label, controls, options }: Question): Step | undefined {
  const [first] = controls;
  if (first === undefined) return undefined;
  const { ref, seen } = first;
  if (seen.role === "button")
    return { act: { kind: "upload", ref, path: "cv.pdf" }, asked: "cv.pdf" };
  if (seen.role === "textbox")
    return { act: { kind: "type", ref, text: textFor(label) }, asked: textFor(label) };
  if (seen.role === "combobox") {
    const option = optionFor(options) ?? pickFor(label);
    return option === undefined
      ? undefined
      : { act: { kind: "select", ref, option }, asked: option };
  }
  const asked = optionFor(controls.map((one) => one.seen.name));
  const choice = controls.find((one) => one.seen.name === asked);
  if (choice === undefined || asked === undefined) return undefined;
  return { act: { kind: "check", ref: choice.ref, checked: true }, asked };
}

export const fillLever = (scope: FillScope): Promise<FieldScore[]> =>
  fillEach(scope, { questionsIn, stepFor });
