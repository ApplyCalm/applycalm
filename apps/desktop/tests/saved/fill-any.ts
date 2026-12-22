// Fills every required question of a form on any site through ApplyCalm's own reader, guard and
// acts, with no code for a site or an application system. It reads the page again before each
// question, as an answer can bring new ones, and goes on to the form's next step while the guard
// lets it. Where the guard stops it, the rest is the person's.
import type { ActResult } from "@applycalm/browser-engine/act";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { takenOf, writtenFor } from "./any-answers.ts";
import { attachAnyCv } from "./any-cv.ts";
import { type AnyQuestion, anyQuestionsIn } from "./any-questions.ts";
import { actOf, type FieldScore, type FillScope, treeOf } from "./fill.ts";
import { shownBy } from "./questions.ts";

export interface AnyFill {
  readonly scores: readonly FieldScore[];
  /** The button to a next step the guard gave to the person, with its answer. */
  readonly stopped?: { readonly label: string; readonly answer: ActResult };
}

interface Done {
  readonly asked: string;
  readonly answer: FieldScore["answer"];
}

const NEXT = /^\W*(save and )?(next|continue)\b|^\P{L}*(التالي|متابعة|استمرار)/iu;
const MOST_STEPS = 12;
const MOST_QUESTIONS = 200;
// A slider moves by keys alone, a step for each.
const SLID = 20;

/** The questions of `tree` by a key that a later read of the same step gives again. */
function keyed(tree: string): ReadonlyMap<string, AnyQuestion> {
  const seen = new Map<string, number>();
  return new Map(
    anyQuestionsIn(tree).map((one) => {
      const label = `${one.label} ${one.controls[0].seen.role}`;
      const before = seen.get(label) ?? 0;
      seen.set(label, before + 1);
      return [`${label} ${before}`, one];
    }),
  );
}

/** What a date's field takes: a date field of the browser takes the first alone. */
const DATES = ["2026-06-01", "01/06/2026", "06/2026"];

/** Types the answer. A date is written again in another order when the field shows another one. */
async function typed(scope: FillScope, question: AnyQuestion): Promise<Done> {
  const [{ ref }] = question.controls;
  const type = (text: string) => actOf(scope, { kind: "type", ref, text });
  const text = writtenFor(question.label);
  let done: Done = { asked: text, answer: await type(text) };
  if (text !== DATES[0]) return done;
  for (const asked of DATES.slice(1)) {
    if (typeof done.answer === "string" || "refused" in done.answer) return done;
    if ("acted" in done.answer && (await shownBy(scope.reader, question)).includes(done.asked))
      return done;
    done = { asked, answer: await type(asked) };
  }
  return done;
}

/** Chooses in a list. One the read shows closed says what it offers once an option is refused. */
async function chosen(scope: FillScope, question: AnyQuestion): Promise<Done> {
  const { label, options, controls } = question;
  const [{ ref }] = controls;
  // A phone's field can be a list of countries that takes the number as text.
  if (/^\d+$/.test(writtenFor(label)) && options.length === 0) return typed(scope, question);
  const first = takenOf(options) ?? writtenFor(label);
  const select = (option: string) => actOf(scope, { kind: "select", ref, option });
  const answer = await select(first);
  const other = "options" in answer ? takenOf(answer.options) : undefined;
  return other === undefined
    ? { asked: first, answer }
    : { asked: other, answer: await select(other) };
}

async function slid(scope: FillScope, ref: string): Promise<Done> {
  let answer: ActResult = { acted: true };
  for (let at = 0; at < SLID && "acted" in answer; at += 1)
    answer = await actOf(scope, { kind: "press", ref, key: "ArrowRight" });
  return { asked: String(SLID), answer };
}

/** Answers `question` as the agent's tools do. */
async function answered(scope: FillScope, question: AnyQuestion): Promise<Done> {
  const { controls } = question;
  const [{ ref, seen }] = controls;
  if (seen.role === "slider") return slid(scope, ref);
  if (seen.role === "combobox" || seen.role === "listbox") return chosen(scope, question);
  if (!["radio", "checkbox", "switch"].includes(seen.role)) return typed(scope, question);
  const asked = takenOf(controls.map((one) => one.seen.name)) ?? seen.name;
  const choice = controls.find((one) => one.seen.name.trim() === asked) ?? controls[0];
  const act: Act = { kind: "check", ref: choice.ref, checked: true };
  return { asked, answer: await actOf(scope, act) };
}

const digits = (words: string) => words.replaceAll(/\D/g, "");

/** Whether `question` shows the answer it was given, with what a page adds to a phone number. */
function holdsAny(question: AnyQuestion, asked: string, shows: string): boolean {
  if (asked === "") return question.shows.includes("[checked]");
  if (/^0\d{8,}$/.test(asked)) return digits(shows).endsWith(asked.slice(1));
  return shows.includes(asked) || question.shows.includes(asked);
}

/** Fills one step of the form, and gives what each of its questions shows at the end. */
async function fillStep(scope: FillScope): Promise<FieldScore[]> {
  const done = new Map<string, Done>();
  let next: readonly [string, AnyQuestion] | undefined;
  const find = async () =>
    [...keyed(await treeOf(scope.reader))].find(([key, one]) => one.required && !done.has(key));
  while (done.size < MOST_QUESTIONS && (next = await find()) !== undefined)
    done.set(next[0], await answered(scope, next[1]));
  const last = keyed(await treeOf(scope.reader));
  const scores: FieldScore[] = [];
  for (const [key, { asked, answer }] of done) {
    const question = last.get(key);
    const shows = question === undefined ? "" : await shownBy(scope.reader, question);
    const acted = typeof answer !== "string" && "acted" in answer;
    const filled = acted && question !== undefined && holdsAny(question, asked, shows);
    const [label, role] = [question?.label ?? key, question?.controls[0].seen.role ?? ""];
    scores.push({ label, role, asked, shows, filled, answer });
  }
  return scores;
}

/** Fills the form step by step, until it has no next one or the next one is the person's. */
export async function fillAny(scope: FillScope): Promise<AnyFill> {
  const scores: FieldScore[] = [];
  let attached = false;
  for (let step = 0; step < MOST_STEPS; step += 1) {
    scores.push(...(await fillStep(scope)));
    // The CV comes last: a page can answer it with a dialog over the rest of the form.
    const cv: FieldScore | undefined = attached ? undefined : await attachAnyCv(scope);
    attached ||= cv !== undefined;
    if (cv !== undefined) scores.push(cv);
    const tree = await treeOf(scope.reader);
    const next = elementLinesOf(tree).find(
      ({ ref, seen }) => ref !== undefined && seen.role === "button" && NEXT.test(seen.name),
    );
    if (next?.ref === undefined) return { scores };
    const answer = await actOf(scope, { kind: "click", ref: next.ref });
    const before = [...keyed(tree).keys()].join("\n");
    const after = [...keyed(await treeOf(scope.reader)).keys()].join("\n");
    if (!("acted" in answer) || before === after)
      return { scores, stopped: { label: next.seen.name, answer } };
  }
  throw new Error(`The form has more than ${MOST_STEPS} steps`);
}
