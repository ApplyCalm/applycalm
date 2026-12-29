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
import { NEXT_ABROAD } from "./any-words.ts";
import { actOf, type FieldScore, type FillScope, treeOf } from "./fill.ts";
import type { Person, PersonPress } from "./person.ts";
import { shownBy } from "./questions.ts";

/** The button to a next step the guard gave to the person, with its answer. */
interface Stopped {
  readonly label: string;
  readonly answer: ActResult;
}

export interface AnyFill {
  readonly scores: readonly FieldScore[];
  readonly stopped?: Stopped;
}

interface AnyScope extends FillScope {
  readonly person: Person;
  readonly press: PersonPress;
}

interface Done {
  readonly asked: string;
  readonly answer: FieldScore["answer"];
}

const NEXT = /^\W*(save and )?(next|continue)\b|^\P{L}*(التالي|متابعة|استمرار)/iu;
const ADD = /^\W*(add|إضافة|أضف)\W*$/iu;
const MOST_STEPS = 12;
const MOST_QUESTIONS = 200;
// A number most sliders can show.
const SLID = "20";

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
  // A box only a calendar fills takes a day of that calendar's own years.
  if (typeof done.answer !== "string" && "shownYear" in done.answer) {
    const asked = `${done.answer.shownYear}-06-01`;
    return { asked, answer: await type(asked) };
  }
  if (text !== DATES[0]) return done;
  for (const asked of DATES.slice(1)) {
    if (typeof done.answer === "string" || "refused" in done.answer) return done;
    if ("acted" in done.answer && (await shownBy(scope.reader, question)).includes(done.asked))
      return done;
    done = { asked, answer: await type(asked) };
  }
  return done;
}

// The first pick is a guess, the next one of the list, and the last one of a list behind that.
const MOST_PICKS = 3;

/** Chooses in a list. One the read shows closed says what it offers once an option is refused. */
async function chosen(scope: FillScope, question: AnyQuestion): Promise<Done> {
  const { label, options, controls } = question;
  const [{ ref, seen }] = controls;
  // A phone's field can be a list of countries that takes the number as text.
  if (seen.role !== "button" && /^\d+$/.test(writtenFor(label)) && options.length === 0)
    return typed(scope, question);
  const select = async (option: string) => ({
    asked: option,
    answer: await actOf(scope, { kind: "select", ref, option }),
  });
  let done = await select(takenOf(options) ?? writtenFor(label));
  if ("refused" in done.answer && done.answer.refused === "only_suggests")
    return typed(scope, question);
  for (let picks = 1; picks < MOST_PICKS && "options" in done.answer; picks += 1) {
    const other = takenOf(done.answer.options);
    if (other === undefined) return done;
    done = await select(other);
  }
  return done;
}

async function slid(scope: FillScope, ref: string): Promise<Done> {
  return { asked: SLID, answer: await actOf(scope, { kind: "type", ref, text: SLID }) };
}

/** Answers `question` as the agent's tools do. */
async function answered(scope: FillScope, question: AnyQuestion): Promise<Done> {
  const { controls } = question;
  const [{ ref, seen }] = controls;
  if (seen.role === "slider") return slid(scope, ref);
  if (["combobox", "listbox", "button"].includes(seen.role)) return chosen(scope, question);
  if (!["radio", "checkbox", "switch"].includes(seen.role)) return typed(scope, question);
  const asked = takenOf(controls.map((one) => one.seen.name)) ?? seen.name;
  const choice = controls.find((one) => one.seen.name.trim() === asked) ?? controls[0];
  const act: Act = { kind: "check", ref: choice.ref, checked: true };
  return { asked, answer: await actOf(scope, act) };
}

const digits = (words: string) => words.replaceAll(/\D/g, "");

/** Whether `question` shows the answer it was given, with what a page adds to a phone number. */
export function holdsAny(question: AnyQuestion, asked: string, shows: string): boolean {
  if (asked === "") return question.shows.includes("[checked]");
  // A calendar writes the day it was asked for with marks of its own.
  if (/^\d{4}-\d\d-\d\d$/.test(asked) && digits(shows) === digits(asked)) return true;
  if (/^0\d{8,}$/.test(asked)) return digits(shows).endsWith(asked.slice(1));
  // A page can part the thousands of an amount, but a number field holds 4.000 as four.
  const number = /^\d+$/.test(asked);
  const parts = number && question.controls[0].seen.role !== "spinbutton";
  const plain = parts ? shows.replaceAll(/(?<=\d)[,.](?=\d{3}(?!\d))/g, "") : shows;
  // 14,000 is not 4000, and neither is 4000.50.
  const holds = (words: string) =>
    number
      ? new RegExp(`(?<!\\d|\\d[.,])${asked}(?!\\d|[.,]0*[1-9])`).test(words)
      : words.includes(asked);
  return holds(plain) || holds(question.shows);
}

/** Fills one step of the form, and gives what each of its questions shows at the end. */
async function fillStep(scope: AnyScope): Promise<FieldScore[]> {
  const done = new Map<string, Done>();
  let next: readonly [string, AnyQuestion] | undefined;
  const { unmarked, theirs } = scope.person;
  const asks = (one: AnyQuestion) =>
    (one.required || one.held || unmarked) && !theirs.includes(one.label);
  const find = async () =>
    [...keyed(await treeOf(scope.reader))].find(([key, one]) => asks(one) && !done.has(key));
  while (done.size < MOST_QUESTIONS && (next = await find()) !== undefined)
    done.set(next[0], await answered(scope, next[1]));
  const last = keyed(await treeOf(scope.reader));
  const scores: FieldScore[] = [];
  for (const [key, { asked, answer }] of done) {
    const question = last.get(key);
    const shows = question === undefined ? "" : await shownBy(scope.reader, question);
    const acted = typeof answer !== "string" && "acted" in answer;
    // The button is still off, so it waited for something else than this box.
    const waits = question?.held === true && !question.required;
    const filled = acted && question !== undefined && !waits && holdsAny(question, asked, shows);
    const [label, role] = [question?.label ?? key, question?.controls[0].seen.role ?? ""];
    scores.push({ label, role, asked, shows, filled, answer });
  }
  return scores;
}

const buttonsIn = (tree: string, named: RegExp) =>
  elementLinesOf(tree).flatMap(({ ref, seen }) =>
    ref !== undefined && seen.role === "button" && named.test(seen.name)
      ? [{ ref, name: seen.name }]
      : [],
  );

/** Adds an entry to each part of the step that has an Add button, and gives those that refused. */
async function addEach(scope: FillScope): Promise<FieldScore[]> {
  const refused: FieldScore[] = [];
  // The last goes first, so a part that grows moves none of those still to press.
  for (let at = buttonsIn(await treeOf(scope.reader), ADD).length - 1; at >= 0; at -= 1) {
    const { ref = "", name = "" } = buttonsIn(await treeOf(scope.reader), ADD)[at] ?? {};
    const answer = await actOf(scope, { kind: "click", ref });
    if (!("acted" in answer))
      refused.push({ label: name, role: "button", asked: "", shows: "", filled: false, answer });
  }
  return refused;
}

/**
 * Whether `after` asks what `before` asked, with no more than errors behind the labels. A page can
 * draw its fields anew with the errors, and then another field's label tells that they are the same.
 */
export function asksTheSame(before: readonly AnyQuestion[], after: readonly AnyQuestion[]) {
  const pairs = before.map((was, at) => [was, after[at]] as const);
  const goesOn = pairs.every(
    ([was, now]) =>
      now?.label.startsWith(was.label) === true &&
      now.controls[0].seen.role === was.controls[0].seen.role,
  );
  const known = pairs.some(
    ([was, now]) => now?.label === was.label || now?.controls[0].ref === was.controls[0].ref,
  );
  return before.length === after.length && goesOn && (known || before.length === 0);
}

/** Presses the button to the next step as the agent does, or says why the form ends here. */
async function goOn(scope: FillScope): Promise<"went" | "no_button" | Stopped> {
  const tree = await treeOf(scope.reader);
  const [next] = [...buttonsIn(tree, NEXT), ...buttonsIn(tree, NEXT_ABROAD)];
  if (next === undefined) return "no_button";
  const answer = await actOf(scope, { kind: "click", ref: next.ref });
  const after = anyQuestionsIn(await treeOf(scope.reader));
  return "acted" in answer && !asksTheSame(anyQuestionsIn(tree), after)
    ? "went"
    : { label: next.name, answer };
}

/** Counts a box that waited for the CV, when the CV turned on the button that sends. */
async function withCv(scope: FillScope, scores: readonly FieldScore[]): Promise<FieldScore[]> {
  if (!scores.some(waitsForCv)) return [...scores];
  const now = anyQuestionsIn(await treeOf(scope.reader));
  const isOn = ({ label }: FieldScore) =>
    now.some((one) => one.label === label && !one.held && one.shows.includes("[checked]"));
  return scores.map((one) => (waitsForCv(one) && isOn(one) ? { ...one, filled: true } : one));
}

const waitsForCv = ({ role, filled, answer }: FieldScore) =>
  role === "checkbox" && !filled && typeof answer !== "string" && "acted" in answer;

/** Fills the form step by step, until it has no next one or the next one is the person's. */
export async function fillAny(scope: AnyScope): Promise<AnyFill> {
  const scores: FieldScore[] = [];
  const { adds, presses } = scope.person;
  const left = [...presses];
  let attached = false;
  for (let step = 0; step < MOST_STEPS; step += 1) {
    if (adds) scores.push(...(await addEach(scope)));
    const filled = await fillStep(scope);
    // The CV comes last: a page can answer it with a dialog over the rest of the form.
    const cv: FieldScore | undefined = attached ? undefined : await attachAnyCv(scope);
    attached ||= cv !== undefined;
    scores.push(...(cv === undefined ? filled : [...(await withCv(scope, filled)), cv]));
    const went = await goOn(scope);
    if (went === "went") continue;
    const persons = left.shift();
    if (persons !== undefined) await scope.press(persons);
    else return went === "no_button" ? { scores } : { scores, stopped: went };
  }
  throw new Error(`The form has more than ${MOST_STEPS} steps`);
}
