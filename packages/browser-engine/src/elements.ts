// The elements of a read the agent may act on, by ref, with the role and the name the guard decides
// by (ARCHITECTURE §4.4). A line that does not parse names no element, so the agent cannot act on it.
import { isBirthDate } from "./guard/birth-date.ts";
import { withCyrillicI } from "./guard/cyrillic-i.ts";
import { type OwnQuestion, questionIn } from "./guard/first-option.ts";
import { isPersonsField } from "./guard/odd.ts";
import { type HeadLine, headsIn, wordsBeforeEach } from "./heads.ts";
import { rememberingLast } from "./last-few.ts";
import { withQuestions } from "./over-choices.ts";
import { partReader } from "./part-kind.ts";
import { depthOf, elementOf, keyPartsOf, partsOf, spaced, wordsIn } from "./read-line.ts";
import { GROUP_ROLES, LIST_ROLES } from "./read-roles.ts";
import {
  ANSWERS,
  ASKS,
  type Asked,
  askedOver,
  asksIn,
  asksNothing,
  bracketed,
  inherited,
  type ListButtons,
  namelessIn,
  optionsOf,
  type Read,
  saidBefore,
  tellsHow,
  unmarked,
} from "./said-before.ts";

/** What a read showed of an element: its role, its accessible name or "", and its groups. */
export interface Seen {
  readonly role: string;
  readonly name: string;
  /** The names of the named groups and radio groups around it, the outermost first. */
  readonly groups?: readonly string[];
  /** Whether the read shows it under a list box, a combobox or an option, named or not. */
  readonly inList?: boolean;
  /** For a field whose own name the words beside it do not show: those words, as a question's. */
  readonly beside?: string;
  /**
   * For a field that names only a part, as "Number": the words over its group that name an ID. For a
   * list with no name whose answer may stand beside it: the words over both that ask for it. For a
   * choice whose group has no name: the words over the choices beside it that only the person answers.
   */
  readonly under?: string;
  /**
   * For a list with no name: the words the read shows inside it, which may be its name, and none
   * where it shows a text box there without its words, as it does for one a page draws.
   */
  readonly inside?: readonly string[];
  /** For a list with no name right after a birth date: the question its first option asks. */
  readonly own?: OwnQuestion;
}

interface OpenGroup {
  readonly depth: number;
  readonly name: string;
}

/** An element a line of a read shows: the line's place, its depth, its ref and what it shows. */
export interface ElementLine {
  readonly index: number;
  readonly depth: number;
  readonly ref?: string;
  readonly seen: Seen;
}

const squashed = (text: string) => unmarked(text).replaceAll(/\s/g, "");

/** Whether `said` shows `name` as one of its parts or as parts that follow each other. */
function shows(said: readonly string[], name: string): boolean {
  const wanted = squashed(name);
  if (wanted === "") return false;
  const parts = said.map(squashed);
  return parts.some((_, from) => {
    let run = "";
    for (let at = from; at < parts.length && run.length < wanted.length; at += 1) run += parts[at];
    return run === wanted;
  });
}

/** The words that tell what a field asks, and their depth where its own name does not tell it. */
interface Beside {
  readonly seen: Pick<Seen, "beside" | "own" | "under">;
  readonly depth?: number;
}

/**
 * The words beside `field` that its name does not show. Lever writes a question so, unlabelled. A
 * field that nothing names, right after another, asks what that one does (`asked`).
 */
function besideOf(read: Read, field: ElementLine, asked: ReadonlyMap<number, Asked>): Beside {
  const said = saidBefore(read, field);
  const { words, after = -1 } = said;
  const { name, role, groups = [] } = field.seen;
  const nameless = namelessIn(read, field);
  // The words of a button keep an odd "i", which the guard holds there.
  const saysHow = (one: string) => tellsHow(role === "button" ? one : withCyrillicI(one));
  if (nameless && words.every(asksNothing)) {
    // Words in brackets may be the question, and "Number" the part it asks for.
    const own = words.filter((one) => unmarked(one) !== "" && !saysHow(one));
    const before = inherited(asked.get(after), groups);
    const asking = spaced([before, ...own].join(" "));
    if (asksNothing(asking) && !own.some(bracketed)) return { seen: {} };
    const isList = field.seen.role === "combobox" && name === "" && own.length === 0;
    const asks = isList && isBirthDate(before) ? questionIn(optionsOf(read, field)) : undefined;
    const depth = (before === "" ? undefined : asked.get(after)?.depth) ?? said.depth;
    return { seen: { beside: asking, ...(asks === undefined ? {} : { own: asks }) }, depth };
  }
  const beside = words.filter((one) => !saysHow(one)).join(" ");
  const over = askedOver(read, field, said, asked);
  const under = over === undefined ? {} : { under: over.words };
  const isNew = beside !== "" && !groups.includes(beside);
  if (nameless)
    return { seen: { ...(isNew ? { beside } : {}), ...under }, depth: over?.depth ?? said.depth };
  if (!isNew) return { seen: {} };
  return { seen: words.length === 0 || shows(words, name) ? {} : { beside } };
}

// What a page shows beside a field, which heads no group: a sign, a link, a tab and what the page
// answers. What such a line holds is its own, as what a control or a heading holds is.
const BESIDE = new Set(
  "alert img link log menuitem option progressbar status tab tooltip".split(" "),
);
const LEVEL = /\[level=([1-6])\]/;

/** A line as the search for a heading takes it, and whether what it holds is its own. */
interface Drawn {
  readonly line: HeadLine;
  readonly closed: boolean;
}

/** What the line at `index` is to the search for a heading (heads.ts), which `holds` lines or not. */
function drawnOf(read: Read, index: number, holds: boolean): Drawn {
  const text = read.lines[index] ?? "";
  const element = read.seenAt.get(index);
  const depth = depthOf(text);
  const { role, name: shown } = element?.seen ?? { role: "", name: "" };
  const name = withCyrillicI(shown);
  const words = tellsHow(name) ? "" : name;
  const own = (kind: HeadLine["kind"], said = "") => ({
    line: { depth, kind, words: said },
    closed: true,
  });
  if (asksIn(read, element)) return own("field", words);
  if (role === "button") return own("button");
  if (ANSWERS.has(role) && role !== "option") return own("choice", words);
  if (BESIDE.has(role)) return own("none");
  const line = { depth, kind: "words", words } as const;
  if (role === "iframe") return { line: { ...line, words: "", holds: "frame" }, closed: false };
  if (role === "list") return { line: { ...line, holds: "list" }, closed: false };
  if (GROUP_ROLES.has(role) && words !== "")
    return {
      line: { ...line, holds: role.endsWith("group") ? "fieldset" : "part" },
      closed: false,
    };
  const level = LEVEL.exec(keyPartsOf(partsOf(text)?.key ?? "")?.attributes ?? "")?.[1];
  const said = withCyrillicI(wordsIn(text));
  if (level !== undefined)
    return { line: { ...line, words: said, level: Number(level) }, closed: true };
  // A row or a cell is named by what the lines in it show.
  return { line: { ...line, words: holds || tellsHow(said) ? "" : said }, closed: false };
}

/** The lines of `read` as the search for a heading takes them, those a control holds left out. */
function headLinesOf(read: Read): HeadLine[] {
  // A link's address and a field's placeholder are written as lines under it.
  const depths = read.lines.map((text) => (/^\s*- \//.test(text) ? -1 : depthOf(text)));
  let next = -1;
  const holds = depths
    .toReversed()
    .map((depth) => {
      const inside = next > depth;
      if (depth !== -1) next = depth;
      return inside;
    })
    .toReversed();
  let closed = Number.POSITIVE_INFINITY;
  return depths.map((depth, index) => {
    if (depth === -1 || depth > closed) return { depth, kind: "none", words: "" };
    const drawn = drawnOf(read, index, holds[index] === true);
    closed = drawn.closed ? depth : Number.POSITIVE_INFINITY;
    return drawn.line;
  });
}

/**
 * The names a field may go by, in the letters the guard reads: its own, and the last words before it
 * when they are not that. A page may link no label to a field, and Chromium then names it by its
 * placeholder.
 */
function namesOf(read: Read, { ref = "", seen }: ElementLine, before: readonly string[]): string[] {
  const name = withCyrillicI(seen.name);
  const own = /[\p{L}#№]/u.test(name) && !tellsHow(name);
  if (!own || read.lists.has(ref)) return [name, ...before];
  return [name, ...(shows(before, name) ? [] : before.slice(-1))];
}

/** `found` with the words over the group of each field that names only a part of an ID. */
function withUnder(read: Read, found: readonly ElementLine[]): ElementLine[] {
  const partOf = partReader();
  const drawn = headLinesOf(read);
  const before = wordsBeforeEach(drawn);
  let headOver: ReturnType<typeof headsIn> | undefined;
  // The named groups around the element, whose names are the questions of the choices in them.
  let open: readonly ElementLine[] = [];
  return found.map((element) => {
    const { role, name } = element.seen;
    open = open.filter((group) => group.depth < element.depth);
    const around = open;
    if (GROUP_ROLES.has(role) && name !== "" && !ASKS.has(role)) open = [...open, element];
    const chooses = ANSWERS.has(role) && role !== "option";
    if (!chooses && !asksIn(read, element)) return element;
    const askers = chooses
      ? around.map(({ index, seen }) => ({ index, names: [withCyrillicI(seen.name)] }))
      : [{ index: element.index, names: namesOf(read, element, before.get(element.index) ?? []) }];
    const parts = askers.flatMap(({ index, names }) =>
      names.flatMap((each) => {
        const kind = partOf(each);
        return kind === "none" ? [] : [{ index, kind }];
      }),
    );
    // One the guard knows by the words around it needs no other.
    if (parts.length === 0 || isPersonsField(element.seen)) return element;
    const heads = (headOver ??= headsIn(drawn));
    const under = parts.flatMap(({ index, kind }) => heads(index, kind) ?? []).at(0);
    return under === undefined ? element : { ...element, seen: { ...element.seen, under } };
  });
}

// More parts than a list's field draws are a list's options.
const MOST_INSIDE = 20;

/** The words inside `element`, a list with no name, but for those of its options. */
function insideOf({ lines, seenAt }: Read, element: ElementLine): Pick<Seen, "inside"> {
  if (element.seen.role !== "combobox" || element.seen.name !== "") return {};
  const words = [wordsIn(lines[element.index] ?? "")];
  for (let at = element.index + 1; depthOf(lines[at]) > element.depth; at += 1) {
    const role = seenAt.get(at)?.seen.role ?? "";
    if (LIST_ROLES.has(role) || words.length > MOST_INSIDE) break;
    const said = wordsIn(lines[at] ?? "");
    if (role === "textbox" && said === "") return { inside: [] };
    words.push(said);
  }
  const inside = words.filter((one) => one !== "");
  return inside.length === 0 ? {} : { inside };
}

/** `found` with the words beside each field that its own name does not show. */
function withBeside(
  lines: readonly string[],
  found: readonly ElementLine[],
  lists: ListButtons,
): ElementLine[] {
  const read = { lines, seenAt: new Map(found.map((element) => [element.index, element])), lists };
  // What each field so far asks, by its place.
  const asked = new Map<number, Asked>();
  const shown = found.map((element) => {
    if (!asksIn(read, element)) return element;
    const { seen, depth } = besideOf(read, element, asked);
    const { name, groups = [] } = element.seen;
    const own = namelessIn(read, element) ? "" : name;
    // An answer beside a field whose name tells that it is the person's asks nothing.
    const isNamed = () => own !== "" && isPersonsField({ role: element.seen.role, name });
    // Few fields have words beside them, so the name of each other one is not judged here.
    const asks = seen.beside === undefined || isNamed() ? own : seen.beside;
    const words = seen.under ?? asks;
    asked.set(element.index, { words, groups, ...(depth === undefined ? {} : { depth }) });
    return { ...element, seen: { ...element.seen, ...seen, ...insideOf(read, element) } };
  });
  return withQuestions(read, withUnder(read, shown));
}

function linesOf(tree: string, lists: ListButtons = new Map()): readonly ElementLine[] {
  const lines = tree.split("\n");
  const found: ElementLine[] = [];
  let open: readonly OpenGroup[] = [];
  let inside: readonly number[] = [];
  for (const [index, line] of lines.entries()) {
    const depth = line.search(/\S/);
    if (depth === -1) continue;
    open = open.filter((group) => group.depth < depth);
    inside = inside.filter((at) => at < depth);
    const element = elementOf(line);
    if (element === undefined) continue;
    const { ref } = element;
    const label = lists.get(ref ?? "");
    const seen = typeof label === "string" ? { ...element.seen, name: label } : element.seen;
    const shown = {
      ...seen,
      ...(open.length === 0 ? {} : { groups: open.map((group) => group.name) }),
      ...(inside.length === 0 ? {} : { inList: true }),
    };
    found.push(
      ref === undefined ? { index, depth, seen: shown } : { index, depth, ref, seen: shown },
    );
    if (GROUP_ROLES.has(seen.role) && seen.name !== "")
      open = [...open, { depth, name: seen.name }];
    if (LIST_ROLES.has(seen.role)) inside = [...inside, depth];
  }
  return withBeside(lines, found, lists);
}

/**
 * Each element of `tree`, with what the read showed of it, in the order of its lines. The buttons
 * of `lists` get the words beside them as fields do.
 */
export const elementLinesOf = rememberingLast(linesOf);

// The tree each map of elements came from, as an act asks more of it than most acts need.
const trees = new WeakMap<ReadonlyMap<string, Seen>, string>();

/** `elements`, noted as those of `tree`, which `withLists` reads again. */
export function readFrom(elements: ReadonlyMap<string, Seen>, tree: string) {
  trees.set(elements, tree);
  return elements;
}

/** `elements` read again, now that the act knows which buttons of theirs open a list. */
export function withLists(elements: ReadonlyMap<string, Seen>, lists: ListButtons) {
  const tree = trees.get(elements);
  if (tree === undefined) throw new Error("No read gave these elements");
  return elementsOf(tree, lists);
}

/** Each element of `tree` that has a ref, with what the read showed of it. */
export function elementsOf(tree: string, lists?: ListButtons): ReadonlyMap<string, Seen> {
  const elements = new Map(
    elementLinesOf(tree, lists).flatMap(({ ref, seen }): [string, Seen][] =>
      ref === undefined ? [] : [[ref, seen]],
    ),
  );
  return readFrom(elements, tree);
}
