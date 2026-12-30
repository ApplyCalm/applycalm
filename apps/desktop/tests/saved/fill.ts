// Fills every required field of the form a tab shows through ApplyCalm's own reader, guard and
// acts, as the agent's tools do, and reads back from the page what each field then shows.
import { type ActResult, actTab } from "@applycalm/browser-engine/act";
import { elementLinesOf, type Seen } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { withElement } from "@applycalm/browser-engine/links";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { holds, optionFor, pickFor, plain, textFor } from "./answers.ts";
import { bareOf, saysCvFailed } from "./cv-failed.ts";

export interface FieldScore {
  readonly label: string;
  readonly role: string;
  readonly asked: string;
  readonly shows: string;
  readonly filled: boolean;
  readonly answer: ActResult | "no_option_known";
}

/** Whether the act itself went through: a page can show the answer while its act was refused. */
export const hasActed = (answer: FieldScore["answer"]): boolean =>
  typeof answer !== "string" && "acted" in answer;

export interface FillScope {
  readonly reader: PageReader;
  readonly folder: string;
  readonly address: string;
}

/** The options of each question that offers a list, by its label. */
type Options = ReadonlyMap<string, readonly string[]>;

interface Wanted {
  readonly ref: string;
  readonly seen: Seen;
  readonly required: boolean;
  /** How many fields of its name and role stand before it. */
  readonly nth: number;
  /** The refs of every field that its read showed. */
  readonly refs: ReadonlySet<string>;
}

export async function treeOf(reader: PageReader): Promise<string> {
  const read = await reader.snapshot();
  if (!("read" in read)) throw new Error(`The form was not read: ${read.refused}`);
  return read.read.tree;
}

const isLike = (one: Pick<Wanted, "seen">, other: Pick<Wanted, "seen">) =>
  one.seen.name === other.seen.name && one.seen.role === other.seen.role;

/** The text fields and lists `tree` shows, in the page's order. */
export function fieldsIn(tree: string): Wanted[] {
  const lines = tree.split("\n");
  const found = elementLinesOf(tree).flatMap(({ index, ref, seen }) =>
    ref !== undefined && (seen.role === "textbox" || seen.role === "combobox")
      ? [{ ref, seen, required: (lines[index] ?? "").includes("[required]") }]
      : [],
  );
  const refs = new Set(found.map(({ ref }) => ref));
  return found.map((one, at) => ({
    ...one,
    refs,
    nth: found.slice(0, at).filter((each) => isLike(each, one)).length,
  }));
}

/**
 * The field of a later read that is `field`: the page can draw one anew, and so change its ref. One
 * that the read of `field` showed too is another field, which moved up as `field` went.
 */
export function againIn(tree: string, field: Wanted): Wanted | undefined {
  const now = fieldsIn(tree).filter((one) => isLike(one, field));
  const same = now.find(({ ref }) => ref === field.ref);
  return same ?? now.find(({ ref, nth }) => nth === field.nth && !field.refs.has(ref));
}

/** What `field` shows a person: the text in it, or the choice its list shows. */
async function shownIn(reader: PageReader, field: Wanted): Promise<string> {
  const ref = againIn(await treeOf(reader), field)?.ref;
  if (ref === undefined) return "";
  const shows = await reader.inRead((tab) =>
    withElement(tab, ref, (element) =>
      element.evaluate((node) => {
        if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) return "";
        const list = node.getAttribute("role") === "combobox" && node.closest(".select__control");
        return list instanceof HTMLElement
          ? (list.querySelector(".select__value-container")?.textContent ?? "")
          : node.value;
      }),
    ),
  );
  return shows === undefined || shows.gone ? "" : shows.value.trim();
}

/** What to ask of the field, or nothing when the form's public questions name no option for it. */
function wantedFor({ seen }: Wanted, options: Options): string | undefined {
  const label = plain(seen.name);
  if (seen.role === "textbox") return textFor(label);
  return optionFor(options.get(label) ?? []) ?? pickFor(label);
}

// This script stands in for an agent, which would say what a question in another language asks.
const MEANS = "A question about the work of the applicant";

/** What an act gave, with the time an upload began, as a page can send something before it. */
type Acted = ActResult & { readonly at?: number };

export async function actOf(scope: FillScope, step: Act): Promise<Acted> {
  const { reader, folder, address } = scope;
  const ended = new AbortController().signal;
  const context = { folder, confirmedSites: [address], ended };
  const at = Date.now();
  const answer = await actTab(reader, context, step);
  if (step.kind === "upload") return { ...answer, at };
  if (!("refused" in answer) || answer.refused !== "needs_meaning") return answer;
  if (step.kind !== "type" && step.kind !== "select" && step.kind !== "check") return answer;
  return actTab(reader, context, { ...step, means: MEANS });
}

interface Filled {
  readonly field: Wanted;
  readonly asked: string | undefined;
  readonly answer: FieldScore["answer"];
}

async function answered(scope: FillScope, field: Wanted, options: Options): Promise<Filled> {
  const { ref, seen } = field;
  const asked = wantedFor(field, options);
  if (asked === undefined) return { field, asked, answer: "no_option_known" };
  const step: Act =
    seen.role === "textbox"
      ? { kind: "type", ref, text: asked }
      : { kind: "select", ref, option: asked };
  return { field, asked, answer: await actOf(scope, step) };
}

/**
 * Fills each required field once, reading the page afresh before each, as the agent does. What each
 * shows is read last, as an answer can empty a field filled before it.
 */
async function fillRequired(scope: FillScope, options: Options): Promise<FieldScore[]> {
  const wanted = fieldsIn(await treeOf(scope.reader)).filter((one) => one.required);
  if (wanted.length === 0) throw new Error("The form shows no field it requires");
  const done: Filled[] = [];
  for (const first of wanted) {
    const field = againIn(await treeOf(scope.reader), first);
    if (field === undefined) throw new Error(`The field ${first.seen.name} went from the form`);
    done.push(await answered(scope, field, options));
  }
  const scores: FieldScore[] = [];
  for (const { field, asked = "", answer } of done) {
    const [label, role] = [plain(field.seen.name), field.seen.role];
    const shows = await shownIn(scope.reader, field);
    const filled = hasActed(answer) && holds(label, asked.trim(), shows);
    scores.push({ label, role, asked, shows, filled, answer });
  }
  return scores;
}

/**
 * Each line of a read that shows cv.pdf, less its ref and depth. One that says the file was not
 * taken, there or beside it, does not show it, unless the page said the same `before` it had one.
 */
export const namesOfCv = (
  lines: readonly string[],
  before: readonly string[] = [],
): readonly string[] =>
  lines
    .filter((line, at) => line.includes("cv.pdf") && !saysCvFailed(lines, at, before))
    .map(bareOf);

/** Whether the lines `now` name cv.pdf once more than those `before`, which can hold it as a hint. */
export function namesAnew(now: readonly string[], before: readonly string[]): boolean {
  const left = [...namesOfCv(before)];
  return namesOfCv(now, before).some((line) => {
    const at = left.indexOf(line);
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
}

const linesNow = async (reader: PageReader) => (await treeOf(reader)).split("\n");

/** Whether the form names cv.pdf anew within five seconds: the page stores the file before it does. */
export async function showsCv(reader: PageReader, before: readonly string[]): Promise<boolean> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) if (namesAnew(await linesNow(reader), before)) return true;
  return false;
}

/** Attaches cv.pdf to the first file field under "Resume/CV", and gives whether the page shows it. */
async function attachCv(scope: FillScope, before: readonly string[]): Promise<FieldScore> {
  const files = elementLinesOf(await treeOf(scope.reader)).filter(
    ({ ref, seen }) =>
      ref !== undefined &&
      seen.name === "Attach" &&
      seen.groups?.some((one) => /resume/i.test(one)),
  );
  let answer: ActResult = { refused: "unknown_element" };
  for (const { ref = "" } of files) {
    answer = await actOf(scope, { kind: "upload", ref, path: "cv.pdf" });
    if (hasActed(answer)) break;
  }
  const shows = hasActed(answer) && (await showsCv(scope.reader, before)) ? "cv.pdf" : "";
  return { label: "Resume/CV", role: "file", asked: "cv.pdf", shows, filled: shows !== "", answer };
}

/** Attaches the CV, as the page can fill fields from it, and then fills what the form requires. */
export async function fillGreenhouse(scope: FillScope, options: Options): Promise<FieldScore[]> {
  const before = await linesNow(scope.reader);
  const cv = await attachCv(scope, before);
  const fields = await fillRequired(scope, options);
  const stays = cv.filled && namesAnew(await linesNow(scope.reader), before);
  return [{ ...cv, shows: stays ? "cv.pdf" : "", filled: stays }, ...fields];
}
