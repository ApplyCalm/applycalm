// Attaches the made-up CV to a form of any site: the CV is one question, however many controls
// of the page take a file for it.
import type { ActResult } from "@applycalm/browser-engine/act";
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import {
  actOf,
  type FieldScore,
  type FillScope,
  hasActed,
  namesAnew,
  showsCv,
  treeOf,
} from "./fill.ts";
import { anyQuestionsIn } from "./any-questions.ts";
import { CV_ABROAD, LETTER, TAKES_ABROAD } from "./any-words.ts";
import { dialogRefuses, failuresBy, under } from "./cv-failed.ts";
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

/** Whether a control's words name another paper than the CV. */
const isOther = (words: string) =>
  (LETTER.test(words) || /\b(portfolio|transcript)\b/i.test(words)) && !isCv(words);

type CvControl = Question["controls"][number] & { readonly label: string };

/** The words that say what `one` takes: its own, its group's, or else the ones just before it. */
function saidBy({ seen }: ElementLine, heading: string): string {
  const own = [seen.name, seen.groups?.at(-1) ?? ""].join(" ").trim();
  if (isCv(own) || seen.groups !== undefined) return own;
  const near = [seen.name, seen.beside ?? ""].join(" ").trim();
  // Words that name another paper say more than a heading above them.
  return isOther(near) ? near : `${near} ${heading}`.trim();
}

// A label is short or tells what to do, and another line only speaks of a letter.
const LABEL_WORDS = 5;
const TOLD = /^(please )?(upload|attach|add|choose|select)\b/i;
const NONE =
  /(?<!\p{L})(no|not|without|kein\w*|nicht|ohne|pas|sans|sin|non|sem|não|بدون|لا|غير)(?!\p{L})/iu;
const asksForLetter = (line: string) =>
  [...line.matchAll(/"([^"]+)"|: (.+)$/g)].some(([, name, text]) => {
    const said = name ?? text ?? "";
    const short = said.split(/\s+/).length <= LABEL_WORDS || TOLD.test(said);
    const isLabel = short && !NONE.test(said.replaceAll(/\([^)]*\)/g, ""));
    return isLabel && LETTER.test(said);
  });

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
  const paper = near.findLast((line) => isCv(line) || asksForLetter(line));
  return paper !== undefined && isCv(paper) ? paper : undefined;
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
    return ref === undefined ||
      said === undefined ||
      isOther(seen.name) ||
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

/** The last heading over the control at `index`, unless a label since then asks for a letter. */
function headingOver(lines: readonly string[], before: readonly ElementLine[], index: number) {
  const heading = before.findLast((each) => each.seen.role === "heading");
  const paper = lines
    .slice((heading?.index ?? -1) + 1, index)
    .findLast((line) => isCv(line) || asksForLetter(line));
  return heading === undefined || (paper !== undefined && !isCv(paper)) ? "" : heading.seen.name;
}

function namedForCv(tree: string): readonly CvControl[] {
  const lines = tree.split("\n");
  const found = elementLinesOf(tree);
  return found.flatMap((one, at) => {
    const { ref, seen } = one;
    const label = saidBy(one, headingOver(lines, found.slice(0, at), one.index));
    const takes = seen.role === "button" || (seen.role === "link" && TAKES.test(seen.name));
    return ref !== undefined && takes && isCv(label) && !READS_IN.test(label)
      ? [{ ...one, ref, label }]
      : [];
  });
}

/** A control that was given the CV, and its place among those of its label. */
interface Given {
  readonly control: CvControl;
  readonly nth: number;
}

/** The control in a later read. A page can draw it anew, which is then the one at its place. */
function foundIn(tree: string, { control, nth }: Given): CvControl | undefined {
  const now = cvControlsIn(tree);
  return (
    now.find(({ ref }) => ref === control.ref) ??
    now.filter((one) => one.label === control.label)[nth]
  );
}

/** The page before the upload. */
interface Before {
  readonly tree: string;
  readonly given: Given;
}

const dialogsIn = (tree: string) =>
  elementLinesOf(tree).filter(({ seen }) => /^(alert)?dialog$/.test(seen.role));

/** The lines of each dialog that `now` shows and `before` did not, which can cover a form. */
export function dialogOver(now: string, before: string): readonly string[] | undefined {
  const known = new Set(
    dialogsIn(before).flatMap(({ ref, seen: { name } }) => [
      ref ?? name,
      ...(name === "" ? [] : [name]),
    ]),
  );
  const lines = now.split("\n");
  // A page can draw the same dialog anew, which its name tells.
  const opened = dialogsIn(now).filter(
    ({ ref, seen }) => !known.has(ref ?? seen.name) && (seen.name === "" || !known.has(seen.name)),
  );
  return opened.length === 0 ? undefined : opened.flatMap(({ index }) => under(lines, index));
}

/**
 * Whether the read `now` still says that the form has the CV: it names the file, or a dialog took the
 * control and every other field out of the read. Nothing means that only the field can tell.
 */
export function readKeepsCv(now: string, { tree, given }: Before): boolean | undefined {
  if (namesAnew(now.split("\n"), tree.split("\n"))) return true;
  if (foundIn(now, given) !== undefined) return undefined;
  const fields = anyQuestionsIn(tree).map(({ controls: [{ ref }] }) => ref);
  const left = new Set(elementLinesOf(now).map(({ ref }) => ref));
  const dialog = dialogOver(now, tree);
  return (
    dialog !== undefined &&
    !dialogRefuses(dialog) &&
    fields.length > 0 &&
    !fields.some((ref) => left.has(ref))
  );
}

/**
 * Whether the field itself holds the CV: a browser's own file button names it in no read. A field
 * can keep a file its page refused since the read `before`.
 */
async function holdsCv({ reader }: FillScope, now: string, before: Before): Promise<boolean> {
  const { tree, given } = before;
  const control = foundIn(now, given);
  if (control === undefined) return false;
  return (
    failuresBy(now.split("\n"), control.index, tree.split("\n")).length === 0 &&
    (await shownBy(reader, { controls: [control] })).includes("cv.pdf")
  );
}

export interface Attached {
  /** The page before the CV. */
  readonly before: string;
  /** Reads the page once more: it can check the file and then let it go. */
  readonly score: () => Promise<FieldScore>;
}

/** Attaches cv.pdf by the first control that takes it, or gives nothing when none asks. */
export async function attachAnyCv(scope: FillScope): Promise<Attached | undefined> {
  let last: { readonly control: CvControl; readonly answer: ActResult } | undefined;
  const tree = await treeOf(scope.reader);
  const controls = cvControlsIn(tree);
  for (const control of controls) {
    const answer = await actOf(scope, { kind: "upload", ref: control.ref, path: "cv.pdf" });
    last = { control, answer };
    if (hasActed(answer)) break;
  }
  if (last === undefined) return undefined;
  const { control, answer } = last;
  const nth = controls.filter((one) => one.label === control.label).indexOf(control);
  const given = { control, nth };
  const keeps = async () => {
    const now = await treeOf(scope.reader);
    return readKeepsCv(now, { tree, given }) ?? (await holdsCv(scope, now, { tree, given }));
  };
  const took =
    hasActed(answer) && ((await showsCv(scope.reader, tree.split("\n"))) || (await keeps()));
  const score = async () => {
    const filled = took && (await keeps());
    const shows = filled ? "cv.pdf" : "";
    const { label, seen } = control;
    return { label, role: seen.role, asked: "cv.pdf", shows, filled, answer };
  };
  return { before: tree, score };
}
