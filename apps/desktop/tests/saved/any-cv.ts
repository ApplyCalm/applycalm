// Attaches the made-up CV to a form of any site: the CV is one question, however many controls
// of the page take a file for it.
import type { ActResult } from "@applycalm/browser-engine/act";
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import { actOf, type FieldScore, type FillScope, showsCv, treeOf } from "./fill.ts";
import { type Question, shownBy } from "./questions.ts";

const CV = /\b(cv|resume)\b|résumé|السيرة|سيرت/i;
// Such a button reads a CV into the form's fields, or says no more than that the form goes out.
const READS_IN =
  /import|autofill|autocomplete|linkedin|indeed|\b(submit|apply|send)\b|[إا]رسال|تقديم/i;

// A site can draw the control as a link, which opens or covers the field that takes the file.
const TAKES = /attach|upload|choose|browse|select|[أإا]رف[اق]|تحميل|رفع/i;

type CvControl = Question["controls"][number] & { readonly label: string };

/** The words that say what `one` takes: its own, its group's, or else the ones just before it. */
function saidBy({ seen }: ElementLine, heading: string): string {
  const own = [seen.name, seen.groups?.at(-1) ?? ""].join(" ").trim();
  if (CV.test(own) || seen.groups !== undefined) return own;
  return [seen.name, seen.beside ?? "", heading].join(" ").trim();
}

/** The buttons and links of the page that take a CV as a file, in its order. */
export function cvControlsIn(tree: string): readonly CvControl[] {
  const found = elementLinesOf(tree);
  return found.flatMap((one, at) => {
    const { ref, seen } = one;
    const heading = found.slice(0, at).findLast((each) => each.seen.role === "heading");
    const label = saidBy(one, heading?.seen.name ?? "");
    const takes = seen.role === "button" || (seen.role === "link" && TAKES.test(seen.name));
    return ref !== undefined && takes && CV.test(label) && !READS_IN.test(label)
      ? [{ ...one, ref, label }]
      : [];
  });
}

/** Whether the field itself holds the CV: a browser's own file button names it in no read. */
async function holdsCv({ reader }: FillScope, { label }: CvControl): Promise<boolean> {
  const again = cvControlsIn(await treeOf(reader)).find((one) => one.label === label);
  return again !== undefined && (await shownBy(reader, { controls: [again] })).includes("cv.pdf");
}

/** Attaches cv.pdf by the first control that takes it, or gives nothing when none asks. */
export async function attachAnyCv(scope: FillScope): Promise<FieldScore | undefined> {
  let last: { readonly control: CvControl; readonly answer: ActResult } | undefined;
  for (const control of cvControlsIn(await treeOf(scope.reader))) {
    const answer = await actOf(scope, { kind: "upload", ref: control.ref, path: "cv.pdf" });
    last = { control, answer };
    if ("acted" in answer) break;
  }
  if (last === undefined) return undefined;
  const { control, answer } = last;
  const filled =
    "acted" in answer && ((await showsCv(scope.reader)) || (await holdsCv(scope, control)));
  const { label, seen } = control;
  return { label, role: seen.role, asked: "cv.pdf", shows: filled ? "cv.pdf" : "", filled, answer };
}
