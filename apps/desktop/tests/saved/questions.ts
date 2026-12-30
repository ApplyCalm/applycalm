// What the fills of Lever's and Ashby's forms share. Neither page gives its questions by GET, so
// each question is read from the tree the agent reads, as its label and the fields under it.
import type { ActResult } from "@applycalm/browser-engine/act";
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { withElement } from "@applycalm/browser-engine/links";
import { partsOf } from "@applycalm/browser-engine/read-line";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { holds, optionFor } from "./answers.ts";
import { failuresBy } from "./cv-failed.ts";
import {
  actOf,
  hasActed,
  type FieldScore,
  type FillScope,
  namesAnew,
  showsCv,
  treeOf,
} from "./fill.ts";

export interface Question {
  readonly label: string;
  /** The fields and the choices of the question, in the page's order. */
  readonly controls: readonly (ElementLine & { readonly ref: string })[];
  /** What a drop-down of the question offers besides the option it stands on. */
  readonly options: readonly string[];
  /** Its lines of the read, which can name cv.pdf or say that a file was not taken. */
  readonly lines: readonly string[];
}

const ROLES = new Set(["textbox", "combobox", "radio", "checkbox", "button"]);
export const depthOf = (line: string) => line.search(/\S/);

/** The question marked at `mark`: from the line at `start` to the last line under that one. */
export function questionFrom(
  lines: readonly string[],
  found: readonly ElementLine[],
  { start, mark }: { readonly start: number; readonly mark: number },
): Question {
  const depth = depthOf(lines[start] ?? "");
  const after = lines.findIndex((line, at) => at > mark && depthOf(line) <= depth);
  const end = after === -1 ? lines.length : after;
  const words = lines.slice(start, mark).map((line) => partsOf(line)?.tail.replace(/^: ?/, ""));
  const inside = found.filter(({ index }) => index > mark && index < end);
  return {
    lines: lines.slice(start, end),
    label: words.filter(Boolean).join(" "),
    controls: inside.flatMap((one) =>
      one.ref !== undefined && ROLES.has(one.seen.role) ? [{ ...one, ref: one.ref }] : [],
    ),
    options: inside.flatMap(({ index, seen }) =>
      seen.role === "option" && !(lines[index] ?? "").includes("[selected]") ? [seen.name] : [],
    ),
  };
}

/** What the element at `ref` holds: its text, its list's choice, or whether it is ticked. */
export async function valueOf(reader: PageReader, ref: string): Promise<string | true> {
  const one = await reader.inRead((tab) =>
    withElement(tab, ref, (element) =>
      element.evaluate((node) => {
        if (node instanceof HTMLSelectElement) return node.selectedOptions[0]?.textContent ?? "";
        if (node instanceof HTMLTextAreaElement) return node.value;
        if (!(node instanceof HTMLInputElement))
          return node instanceof Element && node.getAttribute("aria-pressed") === "true"
            ? true
            : "";
        return node.type === "radio" || node.type === "checkbox" ? node.checked : node.value;
      }),
    ),
  );
  const shows = one === undefined || one.gone ? "" : one.value;
  return typeof shows === "string" ? shows.trim() : shows || "";
}

/** What the fields of `question` show a person: a text, a list's choice or the choices ticked. */
export async function shownBy(
  reader: PageReader,
  { controls }: Pick<Question, "controls">,
): Promise<string> {
  const shown: string[] = [];
  for (const { ref, seen } of controls) {
    const value = await valueOf(reader, ref);
    if (value !== "") shown.push(value === true ? seen.name : value);
  }
  return shown.join(", ");
}

/** An act for a question, and what the question then shows. */
export interface Step {
  readonly act: Act;
  readonly asked: string;
}

/** How one system's form is read and answered. */
export interface FormWays {
  readonly questionsIn: (tree: string) => readonly Question[];
  /** What to do for a question, or nothing for one with no field to fill. */
  readonly stepFor: (question: Question) => Step | undefined;
}

interface Done {
  /** The lines of the question before its answer. */
  readonly before: readonly string[];
  readonly label: string;
  readonly role: string;
  readonly asked: string;
  readonly answer: FieldScore["answer"];
}

/** The step again with an option the list does offer, as the agent takes one from the refusal. */
function offeredInstead({ act }: Step, answer: ActResult): Step | undefined {
  if (act.kind !== "select" || !("options" in answer)) return undefined;
  const option = optionFor(answer.options);
  return option === undefined ? undefined : { act: { ...act, option }, asked: option };
}

async function answered(
  scope: FillScope,
  question: Question,
  { stepFor }: FormWays,
): Promise<Done> {
  const step = stepFor(question);
  const { label, lines } = question;
  const about = { before: lines, label, role: question.controls[0]?.seen.role ?? "" };
  if (step === undefined) return { ...about, asked: "", answer: "no_option_known" };
  const before = (await treeOf(scope.reader)).split("\n");
  const answer: ActResult = await actOf(scope, step.act);
  // Lever reads the CV and writes what it found into the fields nobody has touched yet.
  if (step.act.kind === "upload") await showsCv(scope.reader, before);
  const instead = offeredInstead(step, answer);
  return instead === undefined
    ? { ...about, asked: step.asked, answer }
    : { ...about, asked: instead.asked, answer: await actOf(scope, instead.act) };
}

/** What the question shows of the file it was given: its own field has it, or it names it since. */
async function fileIn(scope: FillScope, question: Question, was: Done): Promise<string> {
  const { lines } = question;
  const failed = elementLinesOf(lines.join("\n")).some(
    ({ index, seen }) => seen.role === "button" && failuresBy(lines, index, was.before).length > 0,
  );
  const has =
    (!failed && (await shownBy(scope.reader, question)).includes("cv.pdf")) ||
    namesAnew(lines, was.before);
  return has ? "cv.pdf" : "";
}

/** Answers each required question once, reading the page afresh before each, as the agent does. */
export async function fillEach(scope: FillScope, ways: FormWays): Promise<FieldScore[]> {
  const { questionsIn } = ways;
  const done: Done[] = [];
  const asked = questionsIn(await treeOf(scope.reader));
  // A page that is still loading, or a new kind of form, asks nothing this can read.
  if (asked.length === 0) throw new Error("The form shows no question to fill");
  for (const [at, { label }] of asked.entries()) {
    const question = questionsIn(await treeOf(scope.reader))[at];
    if (question?.label !== label) throw new Error(`The question ${label} moved on the form`);
    done.push(await answered(scope, question, ways));
  }
  const scores: FieldScore[] = [];
  const last = questionsIn(await treeOf(scope.reader));
  for (const [at, one] of done.entries()) {
    const question = last[at];
    if (question?.label !== one.label || last.length !== done.length)
      throw new Error(`The form changed its questions after ${one.label} was answered`);
    const shows =
      one.asked === "cv.pdf"
        ? await fileIn(scope, question, one)
        : await shownBy(scope.reader, question);
    // A file the form shows already is no answer to a question whose own act was refused.
    const filled =
      hasActed(one.answer) && one.asked !== "" && holds(one.label, one.asked.trim(), shows);
    const { before: _before, ...told } = one;
    scores.push({ ...told, shows, filled });
  }
  return scores;
}
