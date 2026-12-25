// Attaches the made-up CV to a form of any site: the CV is one question, however many controls
// of the page take a file for it.
import type { ActResult } from "@applycalm/browser-engine/act";
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import { actOf, type FieldScore, type FillScope, showsCv, treeOf } from "./fill.ts";
import { CV_ABROAD, LETTER, TAKES_ABROAD } from "./any-words.ts";
import { type Question, shownBy } from "./questions.ts";

const CV = /\b(cv|resume)\b|résumé|السيرة|سيرت/i;
// Such a button reads a CV into the form's fields, or says no more than that the form goes out.
const READS_IN =
  /import|autofill|autocomplete|linkedin|indeed|\b(submit|apply|send)\b|[إا]رسال|تقديم/i;

// Words over a control that say the same.
const FILLS_IN = /\b(import|autofill|autocomplete)\b/i;

// A site can draw the control as a link, which opens or covers the field that takes the file.
const TAKES = /attach|upload|choose|browse|select|[أإا]رف[اق]|تحميل|رفع/i;

// What a field that takes files says of them in the tree.
const FILES = /^\s*- \/accept:/;

const isCv = (words: string) => CV.test(words) || CV_ABROAD.test(words);

type CvControl = Question["controls"][number] & { readonly label: string };

/** The words that say what `one` takes: its own, its group's, or else the ones just before it. */
function saidBy({ seen }: ElementLine, heading: string): string {
  const own = [seen.name, seen.groups?.at(-1) ?? ""].join(" ").trim();
  if (isCv(own) || seen.groups !== undefined) return own;
  return [seen.name, seen.beside ?? "", heading].join(" ").trim();
}

// How many lines before a field that takes files can hold the words that ask for them.
const WORDS_BEFORE = 8;

/** What the few lines before the one at `index` say of the CV, back to `other`, another field. */
function saidBefore(lines: readonly string[], index: number, other: number): string | undefined {
  // What a list between them offers is no word of the page's.
  const words = (from: number) =>
    lines.slice(from, index).filter((line) => !/^\s*- (option|button)\b|^\s*- \//.test(line));
  // Words between two fields that take files are those of the second one.
  const own = words(other + 1).filter((line) => /: .*\p{L}|"/u.test(line));
  const near = (own.length > 0 ? own : words(0)).slice(-WORDS_BEFORE);
  const last = near.at(-1) ?? "";
  return LETTER.test(last) && !isCv(last) ? undefined : near.findLast(isCv);
}

/** The fields that take files, and what the few lines before each say, where that names the CV. */
function fileFieldsIn(tree: string): readonly CvControl[] {
  const lines = tree.split("\n");
  const takers = elementLinesOf(tree).filter(
    ({ ref, seen, index }) =>
      ref !== undefined &&
      seen.role === "button" &&
      (FILES.test(lines[index + 1] ?? "") ||
        [TAKES, TAKES_ABROAD].some((each) => each.test(seen.name))),
  );
  return takers.flatMap((one, at) => {
    const { ref, seen, index } = one;
    const said = saidBefore(lines, index, takers[at - 1]?.index ?? -1);
    const other = LETTER.test(seen.name) && !isCv(seen.name);
    return ref === undefined ||
      said === undefined ||
      other ||
      FILLS_IN.test(said) ||
      READS_IN.test(seen.name)
      ? []
      : [{ ...one, ref, label: `${said.trim()} ${seen.name}` }];
  });
}

/** The buttons and links of the page that take a CV as a file: the ones named so come first. */
export function cvControlsIn(tree: string): readonly CvControl[] {
  const named = namedForCv(tree);
  const refs = new Set(named.map(({ ref }) => ref));
  return [...named, ...fileFieldsIn(tree).filter(({ ref }) => !refs.has(ref))];
}

function namedForCv(tree: string): readonly CvControl[] {
  const found = elementLinesOf(tree);
  return found.flatMap((one, at) => {
    const { ref, seen } = one;
    const heading = found.slice(0, at).findLast((each) => each.seen.role === "heading");
    const label = saidBy(one, heading?.seen.name ?? "");
    const takes = seen.role === "button" || (seen.role === "link" && TAKES.test(seen.name));
    return ref !== undefined && takes && isCv(label) && !READS_IN.test(label)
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
