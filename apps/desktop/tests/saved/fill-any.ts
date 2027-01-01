// Fills every required question of a form on any site through ApplyCalm's own reader, guard and
// acts, with no code for a site or an application system. It reads the page again before each
// question, as an answer can bring new ones, and goes on to the form's next step while the guard
// lets it. Where the guard stops it, the rest is the person's.
import type { ActResult } from "@applycalm/browser-engine/act";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { takenOf, writtenFor } from "./any-answers.ts";
import { type Attached, attachAnyCv, dialogOver } from "./any-cv.ts";
import { asksItself, holdsAny, isChoice } from "./any-holds.ts";
import { nextPart, type Opened, openIn, partsIn } from "./any-parts.ts";
import { type AnyQuestion, anyQuestionsIn } from "./any-questions.ts";
import { NEXT_ABROAD } from "./any-words.ts";
import { actOf, hasActed, type FieldScore, type FillScope, treeOf } from "./fill.ts";
import type { Person, PersonPress } from "./person.ts";
import { shownBy, valueOf } from "./questions.ts";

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

/** What asks `one`, less the choice that a button which asks for itself has in its name. */
const askedBy = (one: AnyQuestion) =>
  `${asksItself(one) ? "" : one.label} ${one.controls[0].seen.role}`;

/** The questions of `tree` by a key that a later read of the same step gives again. */
function keyed(tree: string): ReadonlyMap<string, AnyQuestion> {
  const seen = new Map<string, number>();
  return new Map(
    anyQuestionsIn(tree).map((one) => {
      const label = askedBy(one);
      const before = seen.get(label) ?? 0;
      seen.set(label, before + 1);
      return [`${label} ${before}`, one];
    }),
  );
}

const refOf = (one: AnyQuestion) => one.controls[0].ref;

/** A question in one read of its step: its key, and the refs and open parts of all that read. */
export interface Place {
  readonly key: string;
  readonly one: AnyQuestion;
  readonly refs: ReadonlySet<string>;
  readonly open: readonly string[];
}

/** The questions of `tree`, each at its place. */
export function placesIn(tree: string): readonly Place[] {
  const found = [...keyed(tree)];
  const refs = new Set(found.map(([, one]) => refOf(one)));
  const open = openIn(tree);
  return found.map(([key, one]) => ({ key, one, refs, open }));
}

/**
 * Each of `places` as a later read shows it: the same field, or else one drawn anew at its key. One
 * that the read before showed too is another field, which moved up as the first one went, and so may
 * any be once a part that was open has closed.
 */
export function foundAgain(places: readonly Place[], tree: string): readonly (Place | undefined)[] {
  const now = placesIn(tree);
  const byRef = new Map(now.map((place) => [refOf(place.one), place]));
  const openNow = new Set(openIn(tree));
  return places.map(({ key, one, refs, open }) => {
    const same = byRef.get(refOf(one));
    if (same !== undefined && askedBy(same.one) === askedBy(one)) return same;
    if (!open.every((part) => openNow.has(part))) return undefined;
    return now.find((place) => place.key === key && !refs.has(refOf(place.one)));
  });
}

/** `rows`, and those of `later` that are none of them drawn anew and filled once more. */
export function withNew<R extends { readonly place: Place }>(
  rows: readonly R[],
  later: readonly R[],
): readonly R[] {
  const known = new Set(rows.map(({ place }) => refOf(place.one)));
  return [...rows, ...later.filter(({ place }) => !known.has(refOf(place.one)))];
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
    // Only a date that was written can show another one. What stopped an act stops the next one too.
    if (!hasActed(done.answer)) return done;
    if ((await shownBy(scope.reader, question)).includes(done.asked)) return done;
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
  if (!isChoice(seen)) return typed(scope, question);
  const asked = takenOf(controls.map((one) => one.seen.name)) ?? seen.name;
  const choice = controls.find((one) => one.seen.name.trim() === asked) ?? controls[0];
  const act: Act = { kind: "check", ref: choice.ref, checked: true };
  return { asked, answer: await actOf(scope, act) };
}

/** A question of the step that was answered, and what it then showed. */
interface Row {
  /** Where the last read that showed it had it. */
  readonly place: Place;
  /** The question before it was answered. */
  readonly was: AnyQuestion;
  /** The question just after it was answered. */
  readonly once: AnyQuestion;
  readonly done: Done;
  /** Whether the button that sends was still off, so it waits for something else than this box. */
  readonly waits: boolean;
  readonly score: FieldScore;
}

/** `question` with each part-ticked box that is ticked too, as a group's page can draw its one pick. */
async function settled(scope: FillScope, question: AnyQuestion): Promise<AnyQuestion> {
  const { shown } = question;
  const ticked = [...shown.ticked];
  for (const { ref, seen } of shown.mixed)
    if ((await valueOf(scope.reader, ref)) === true) ticked.push(seen.name.trim());
  return { ...question, shown: { ...shown, ticked } };
}

type Given = Pick<Row, "place" | "was" | "once" | "done">;

/** What `question` shows of the answer it was given. */
async function rowOf(
  scope: FillScope,
  { place, was, once, done }: Given,
  { question, waits }: { readonly question: AnyQuestion | undefined; readonly waits: boolean },
): Promise<Row> {
  const { asked, answer } = done;
  const shows = question === undefined ? "" : await shownBy(scope.reader, question);
  const filled =
    hasActed(answer) &&
    question !== undefined &&
    !waits &&
    holdsAny(await settled(scope, question), asked, shows, { was, once });
  const [label, role] = [was.label, was.controls[0].seen.role];
  return { place, was, once, done, waits, score: { label, role, asked, shows, filled, answer } };
}

type Refs = ReadonlySet<string>;

/** Fills what a step asks beside `before`, and gives what each of its questions shows at the end. */
async function fillStep(scope: AnyScope, before: Refs): Promise<Row[]> {
  let given: readonly Given[] = [];
  const { unmarked, theirs } = scope.person;
  const asks = (one: AnyQuestion) =>
    (one.required || one.held || unmarked) && !theirs.includes(one.label);
  let tree = await treeOf(scope.reader);
  let found: readonly (Place | undefined)[] = [];
  const find = () => {
    const answeredRefs = new Set(found.map((place) => place && refOf(place.one)));
    return placesIn(tree).find(
      ({ one }) => asks(one) && !before.has(refOf(one)) && !answeredRefs.has(refOf(one)),
    );
  };
  for (let next = find(); next !== undefined && given.length < MOST_QUESTIONS; next = find()) {
    const was = next.one;
    const done = await answered(scope, was);
    tree = await treeOf(scope.reader);
    found = foundAgain([...given.map(({ place }) => place), next], tree);
    const once = found.at(-1)?.one ?? was;
    given = [...given, { place: next, was, once, done }].map((one, at) => ({
      ...one,
      place: found[at] ?? one.place,
    }));
  }
  const rows: Row[] = [];
  for (const [at, one] of given.entries()) {
    const question = found[at]?.one;
    const waits = question?.held === true && !question.required;
    rows.push(await rowOf(scope, one, { question, waits }));
  }
  return rows;
}

/**
 * Reads the step again once the CV is on it. A page can empty a field as it takes the file, and can
 * turn on the button a box waited for. Fields a dialog covers by then keep what they showed before,
 * and one that went from among the others holds nothing.
 */
async function afterCv(scope: FillScope, rows: readonly Row[], before: string): Promise<Row[]> {
  const tree = await treeOf(scope.reader);
  const now = foundAgain(
    rows.map(({ place }) => place),
    tree,
  );
  // A dialog can ask for an email too, so one that is found by its key alone is no sign of the form.
  const refs = new Set(placesIn(tree).map(({ one }) => refOf(one)));
  const covered =
    dialogOver(tree, before) !== undefined && !rows.some(({ place }) => refs.has(refOf(place.one)));
  if (covered && now.includes(undefined)) return [...rows];
  const again: Row[] = [];
  for (const [at, row] of rows.entries()) {
    const question = now[at]?.one;
    const waits = row.waits && question?.held === true;
    again.push(await rowOf(scope, row, { question, waits }));
  }
  return again;
}

const buttonsIn = (tree: string, named: RegExp) =>
  elementLinesOf(tree).flatMap(({ ref, seen }) =>
    ref !== undefined && seen.role === "button" && named.test(seen.name)
      ? [{ ref, name: seen.name }]
      : [],
  );

const unfilled = (label: string, answer: ActResult): FieldScore => ({
  label,
  role: "button",
  asked: "",
  shows: "",
  filled: false,
  answer,
});

/**
 * Opens the next closed part of the step as the agent does, and gives what the step showed before it.
 * A part the tab goes to the person for ends the score, as it ends the agent's turn.
 */
async function openNext(
  scope: FillScope,
  opened: Opened,
): Promise<{ readonly before: Refs; readonly refused: readonly FieldScore[] } | undefined> {
  const tree = await treeOf(scope.reader);
  const next = nextPart(partsIn(tree), opened);
  if (next === undefined) return undefined;
  const answer = await actOf(scope, { kind: "click", ref: next.ref });
  if ("handoff" in answer) throw new Error(`The part ${next.name} went to the person`);
  const before = new Set(elementLinesOf(tree).flatMap(({ ref }) => ref ?? []));
  return { before, refused: hasActed(answer) ? [] : [unfilled(next.name, answer)] };
}

/** Adds an entry to each part with an Add button that was not there `before`, and gives those refused. */
async function addEach(scope: FillScope, before: Refs): Promise<FieldScore[]> {
  const refused: FieldScore[] = [];
  const adds = async () =>
    buttonsIn(await treeOf(scope.reader), ADD).filter(({ ref }) => !before.has(ref));
  // The last goes first, so a part that grows moves none of those still to press.
  for (let at = (await adds()).length - 1; at >= 0; at -= 1) {
    const { ref = "", name = "" } = (await adds())[at] ?? {};
    const answer = await actOf(scope, { kind: "click", ref });
    if (!hasActed(answer)) refused.push(unfilled(name, answer));
  }
  return refused;
}

/** What was filled of a step so far, what of it is no question's, and whether the CV is on the form. */
interface Filled {
  readonly rows: readonly Row[];
  readonly others: readonly FieldScore[];
  readonly attached: boolean;
}

/** Fills what the step shows now and did not show `before`: its entries, its questions and the CV. */
async function fillShown(scope: AnyScope, before: Refs, attached: boolean): Promise<Filled> {
  const added = scope.person.adds ? await addEach(scope, before) : [];
  const rows = await fillStep(scope, before);
  // The CV comes last: a page can answer it with a dialog over the rest of the form.
  const cv: Attached | undefined = attached ? undefined : await attachAnyCv(scope);
  if (cv === undefined) return { rows, others: added, attached };
  const last = await afterCv(scope, rows, cv.before);
  return { rows: last, others: [...added, await cv.score()], attached: true };
}

/**
 * Each of `rows` as the step shows it now, so a field that a later part emptied counts as not filled.
 * One whose part is closed keeps what it last showed.
 */
async function seenAgain(scope: FillScope, rows: readonly Row[]): Promise<Row[]> {
  const places = foundAgain(
    rows.map(({ place }) => place),
    await treeOf(scope.reader),
  );
  const again: Row[] = [];
  for (const [at, row] of rows.entries()) {
    const place = places[at];
    const waits = row.waits && place?.one.held === true;
    again.push(
      place === undefined
        ? row
        : { ...(await rowOf(scope, row, { question: place.one, waits })), place },
    );
  }
  return again;
}

/** Fills what is open in the step first, and then each closed part, one after the other. */
async function fillParts(
  scope: AnyScope,
  attached: boolean,
): Promise<{ readonly scores: readonly FieldScore[]; readonly attached: boolean }> {
  let filled = await fillShown(scope, new Set(), attached);
  const opened: Opened = { keys: new Set(), presses: 0 };
  for (let part = await openNext(scope, opened); part; part = await openNext(scope, opened)) {
    const now = await fillShown(scope, part.before, filled.attached);
    const rows = withNew(await seenAgain(scope, filled.rows), now.rows);
    filled = { ...now, rows, others: [...filled.others, ...part.refused, ...now.others] };
  }
  const scores = [...filled.rows.map(({ score }) => score), ...filled.others];
  return { scores, attached: filled.attached };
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

/** Fills the form step by step, until it has no next one or the next one is the person's. */
export async function fillAny(scope: AnyScope): Promise<AnyFill> {
  const scores: FieldScore[] = [];
  const left = [...scope.person.presses];
  let attached = false;
  for (let step = 0; step < MOST_STEPS; step += 1) {
    const filled = await fillParts(scope, attached);
    attached = filled.attached;
    scores.push(...filled.scores);
    const went = await goOn(scope);
    if (went === "went") continue;
    const persons = left.shift();
    if (persons !== undefined) await scope.press(persons);
    else return went === "no_button" ? { scores } : { scores, stopped: went };
  }
  throw new Error(`The form has more than ${MOST_STEPS} steps`);
}
