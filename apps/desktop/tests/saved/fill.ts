// Fills every required field of the form a tab shows through ApplyCalm's own reader, guard and
// acts, as the agent's tools do, and reads back from the page what each field then shows.
import { type ActResult, actTab } from "@applycalm/browser-engine/act";
import { elementLinesOf, type Seen } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { withElement } from "@applycalm/browser-engine/links";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { holds, optionFor, pickFor, plain, textFor } from "./answers.ts";

export interface FieldScore {
  readonly label: string;
  readonly role: string;
  readonly asked: string;
  readonly shows: string;
  readonly filled: boolean;
  readonly answer: ActResult | "no_option_known";
}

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
}

export async function treeOf(reader: PageReader): Promise<string> {
  const read = await reader.snapshot();
  if (!("read" in read)) throw new Error(`The form was not read: ${read.refused}`);
  return read.read.tree;
}

/** The text fields and lists `tree` shows, in the page's order. */
function fieldsIn(tree: string): Wanted[] {
  const lines = tree.split("\n");
  return elementLinesOf(tree).flatMap(({ index, ref, seen }) =>
    ref !== undefined && (seen.role === "textbox" || seen.role === "combobox")
      ? [{ ref, seen, required: (lines[index] ?? "").includes("[required]") }]
      : [],
  );
}

/** The field of a later read that is `field`: the page can draw one anew, and so change its ref. */
const againIn = (tree: string, field: Wanted): Wanted | undefined =>
  fieldsIn(tree).find(({ seen }) => seen.name === field.seen.name && seen.role === field.seen.role);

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

export async function actOf(scope: FillScope, step: Act): Promise<ActResult> {
  const { reader, folder, address } = scope;
  const ended = new AbortController().signal;
  const context = { folder, confirmedSites: [address], ended };
  const answer = await actTab(reader, context, step);
  if (!("refused" in answer) || answer.refused !== "needs_meaning") return answer;
  if (step.kind !== "type" && step.kind !== "select" && step.kind !== "check") return answer;
  return actTab(reader, context, { ...step, means: MEANS });
}

/** Fills each required field once, reading the page afresh before each, as the agent does. */
export async function fillRequired(scope: FillScope, options: Options): Promise<FieldScore[]> {
  const scores: FieldScore[] = [];
  for (const first of fieldsIn(await treeOf(scope.reader)).filter((one) => one.required)) {
    const field = againIn(await treeOf(scope.reader), first);
    if (field === undefined) throw new Error(`The field ${first.seen.name} went from the form`);
    const { ref, seen } = field;
    const asked = wantedFor(field, options);
    const about = { label: plain(seen.name), role: seen.role, asked: asked ?? "" };
    if (asked === undefined) {
      scores.push({ ...about, shows: "", filled: false, answer: "no_option_known" });
      continue;
    }
    const step: Act =
      seen.role === "textbox"
        ? { kind: "type", ref, text: asked }
        : { kind: "select", ref, option: asked };
    const answer = await actOf(scope, step);
    const shows = await shownIn(scope.reader, field);
    scores.push({ ...about, shows, filled: holds(about.label, asked.trim(), shows), answer });
  }
  return scores;
}

/** Whether the form shows cv.pdf within five seconds: the page stores the file before it does. */
export async function showsCv(reader: PageReader): Promise<boolean> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) if ((await treeOf(reader)).includes("cv.pdf")) return true;
  return false;
}

/** Attaches cv.pdf to the first file field under "Resume/CV", and gives whether the page shows it. */
export async function attachCv(scope: FillScope): Promise<FieldScore> {
  const files = elementLinesOf(await treeOf(scope.reader)).filter(
    ({ ref, seen }) =>
      ref !== undefined &&
      seen.name === "Attach" &&
      seen.groups?.some((one) => /resume/i.test(one)),
  );
  let answer: ActResult = { refused: "unknown_element" };
  for (const { ref = "" } of files) {
    answer = await actOf(scope, { kind: "upload", ref, path: "cv.pdf" });
    if ("acted" in answer) break;
  }
  const shows = (await showsCv(scope.reader)) ? "cv.pdf" : "";
  return { label: "Resume/CV", role: "file", asked: "cv.pdf", shows, filled: shows !== "", answer };
}
