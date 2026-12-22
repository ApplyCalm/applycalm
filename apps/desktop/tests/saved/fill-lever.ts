// Fills every required question of the Lever form a tab shows through ApplyCalm's own reader, guard
// and acts. Lever marks a question with ✱ and gives most fields no label, so a question here is the
// list item around its mark. What each field shows is read last, as Lever empties and fills some.
import type { ActResult } from "@applycalm/browser-engine/act";
import { type ElementLine, elementLinesOf, partsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { holds, optionFor, pickFor, textFor } from "./answers.ts";
import { actOf, type FieldScore, type FillScope, showsCv, treeOf } from "./fill.ts";

interface Question {
  readonly label: string;
  /** The fields and the choices of the question, in the page's order. */
  readonly controls: readonly (ElementLine & { readonly ref: string })[];
  /** What a drop-down of the question offers besides the option it stands on. */
  readonly options: readonly string[];
}

const ROLES = new Set(["textbox", "combobox", "radio", "checkbox", "button"]);
const depthOf = (line: string) => line.search(/\S/);

/** The question whose mark is at `mark`: its item, from its first line to the last under it. */
function questionAt(lines: readonly string[], found: readonly ElementLine[], mark: number) {
  let [start, depth] = [mark, depthOf(lines[mark] ?? "")];
  while (start > 0 && !(lines[start] ?? "").trim().startsWith("- listitem")) {
    start -= 1;
    while (start > 0 && depthOf(lines[start] ?? "") >= depth) start -= 1;
    depth = depthOf(lines[start] ?? "");
  }
  const after = lines.findIndex((line, at) => at > mark && depthOf(line) <= depth);
  const end = after === -1 ? lines.length : after;
  const words = lines.slice(start, mark).map((line) => partsOf(line)?.tail.replace(/^: ?/, ""));
  const inside = found.filter(({ index }) => index > mark && index < end);
  return {
    label: words.filter(Boolean).join(" "),
    controls: inside.flatMap((one) =>
      one.ref !== undefined && ROLES.has(one.seen.role) ? [{ ...one, ref: one.ref }] : [],
    ),
    options: inside.flatMap(({ index, seen }) =>
      seen.role === "option" && !(lines[index] ?? "").includes("[selected]") ? [seen.name] : [],
    ),
  };
}

function questionsIn(tree: string): Question[] {
  const lines = tree.split("\n");
  const found = elementLinesOf(tree);
  return lines.flatMap((line, at) => (line.endsWith(": ✱") ? [questionAt(lines, found, at)] : []));
}

/** What to do for `question`, and what it then shows, or nothing for one with no field to fill. */
function stepFor({ label, controls, options }: Question): { act: Act; asked: string } | undefined {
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

/** What the fields of `question` show a person: a text, a list's choice or the choices ticked. */
async function shownBy(reader: PageReader, { controls }: Question): Promise<string> {
  const shown: string[] = [];
  for (const { ref, seen } of controls) {
    const one = await reader.inRead((tab) =>
      tab.locator(`aria-ref=${ref}`).evaluate((node) => {
        if (node instanceof HTMLSelectElement) return node.selectedOptions[0]?.textContent ?? "";
        if (node instanceof HTMLTextAreaElement) return node.value;
        if (!(node instanceof HTMLInputElement)) return "";
        return node.type === "radio" || node.type === "checkbox" ? node.checked : node.value;
      }),
    );
    if (one === true) shown.push(seen.name);
    if (typeof one === "string" && one.trim() !== "") shown.push(one.trim());
  }
  return shown.join(", ");
}

interface Done {
  readonly label: string;
  readonly role: string;
  readonly asked: string;
  readonly answer: FieldScore["answer"];
}

async function answered(scope: FillScope, question: Question): Promise<Done> {
  const step = stepFor(question);
  const about = { label: question.label, role: question.controls[0]?.seen.role ?? "" };
  if (step === undefined) return { ...about, asked: "", answer: "no_option_known" };
  const answer: ActResult = await actOf(scope, step.act);
  // Lever reads the CV and writes what it found into the fields nobody has touched yet.
  if (step.act.kind === "upload") await showsCv(scope.reader);
  return { ...about, asked: step.asked, answer };
}

/** Answers each required question once, reading the page afresh before each, as the agent does. */
export async function fillLever(scope: FillScope): Promise<FieldScore[]> {
  const done: Done[] = [];
  for (const [at, { label }] of questionsIn(await treeOf(scope.reader)).entries()) {
    const question = questionsIn(await treeOf(scope.reader))[at];
    if (question?.label !== label) throw new Error(`The question ${label} moved on the form`);
    done.push(await answered(scope, question));
  }
  const tree = await treeOf(scope.reader);
  const scores: FieldScore[] = [];
  for (const [at, question] of questionsIn(tree).entries()) {
    const one = done[at];
    if (one === undefined) throw new Error(`The form came to ask ${question.label}`);
    const file = one.role === "button" && tree.includes("cv.pdf") ? "cv.pdf" : "";
    const shows = one.role === "button" ? file : await shownBy(scope.reader, question);
    const filled = one.asked !== "" && holds(one.label, one.asked.trim(), shows);
    scores.push({ ...one, shows, filled });
  }
  return scores;
}
