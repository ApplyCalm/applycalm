// The elements of a read the agent may act on, by ref, with the role and the name the guard decides
// by (ARCHITECTURE §4.4). A line that does not parse names no element, so the agent cannot act on it.
import { Option, Schema } from "effect";
import { isAnyPart, lessEnd, onlyHow } from "./answer-words.ts";
import { isBirthDate } from "./guard/birth-date.ts";
import { withCyrillicI } from "./guard/cyrillic-i.ts";
import { type OwnQuestion, questionIn } from "./guard/first-option.ts";
import { holdsOdd, isPersonsField } from "./guard/odd.ts";
import { type HeadLine, headsIn, wordsBeforeEach } from "./heads.ts";
import { rememberingLast } from "./last-few.ts";
import { partReader } from "./part-kind.ts";
import { GROUP_ROLES, LIST_ROLES } from "./read-roles.ts";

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
  /** For a field that names only a part, as "Number": the words over its group that name an ID. */
  readonly under?: string;
  /**
   * For a list with no name: the words the read shows inside it, which may be its name, and none
   * where it shows a text box there without its words, as it does for one a page draws.
   */
  readonly inside?: readonly string[];
  /** For a list with no name right after a birth date: the question its first option asks. */
  readonly own?: OwnQuestion;
}

// Playwright writes each element as `- key` or `- key: text`. A key that holds ": ", " #", a brace
// or a backtick is put in single quotes, each quote inside written twice.
const LEAD = /^ *- /;
const QUOTED = /^'((?:[^']|'')*)'(?=:(?: |$)|$)/;
// The key: a role, its name written as JSON, and the attributes in brackets, the ref among them.
const KEY = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)$/;
const REF = /\[ref=([a-z0-9]+)\]/;

const readName = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String));

/** A line of a read: its spaces and dash, its key, whether the key is quoted, and what follows. */
export interface LineParts {
  readonly lead: string;
  readonly key: string;
  readonly quoted: boolean;
  /** "", or ":" before the lines under it, or ": " and the element's text. */
  readonly tail: string;
}

/** The parts of `line`, or nothing when it is no line of an element. */
export function partsOf(line: string): LineParts | undefined {
  const lead = LEAD.exec(line)?.[0];
  if (lead === undefined) return undefined;
  const body = line.slice(lead.length);
  if (body.startsWith("'")) {
    const quoted = QUOTED.exec(body);
    if (quoted === null) return undefined;
    const key = (quoted[1] ?? "").replaceAll("''", "'");
    return { lead, key, quoted: true, tail: body.slice(quoted[0].length) };
  }
  // An unquoted key holds no ": ", so the first one starts the element's text.
  const end = body.search(/:(?: |$)/);
  if (end === -1) return { lead, key: body, quoted: false, tail: "" };
  return { lead, key: body.slice(0, end), quoted: false, tail: body.slice(end) };
}

/** A key's role, its name written as JSON when it has one, and its attributes. */
export interface KeyParts {
  readonly role: string;
  readonly written?: string;
  readonly attributes: string;
}

/** The parts of `key`, or nothing when it names no element. */
export function keyPartsOf(key: string): KeyParts | undefined {
  const parts = KEY.exec(key);
  if (parts === null) return undefined;
  const [, role = "", written, attributes = ""] = parts;
  return written === undefined ? { role, attributes } : { role, written, attributes };
}

// Playwright writes a text that needs it in double quotes, with these escapes (Playwright 1.65).
const ESCAPES = new Map([
  ["\\", "\\"],
  ['"', '"'],
  ["b", "\b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
]);

// JavaScript counts three odd characters as spaces, which must not be lost with the plain ones.
const SPACES = /[^\S\uFEFF\u2028\u2029]+/gu;

/** `words` with one space between them and none around them, and each odd character kept. */
export const spaced = (words: string) => words.replaceAll(SPACES, " ").replaceAll(/^ | $/g, "");

/** The text Playwright wrote as `written`, with its spaces run together as a name's are. */
export function textOf(written: string): string {
  const quoted = written.length > 1 && written.startsWith('"') && written.endsWith('"');
  const text = quoted
    ? written
        .slice(1, -1)
        .replaceAll(/\\(x[0-9a-f]{2}|.)/g, (_, code: string) =>
          code.length === 3
            ? String.fromCodePoint(Number.parseInt(code.slice(1), 16))
            : (ESCAPES.get(code) ?? code),
        )
    : written;
  return spaced(text);
}

/** What `line` shows of an element, with its ref when it has one. */
function elementOf(line: string): { readonly ref?: string; readonly seen: Seen } | undefined {
  const key = partsOf(line)?.key;
  const parts = key === undefined ? undefined : keyPartsOf(key);
  if (parts === undefined) return undefined;
  const { role, written, attributes } = parts;
  const ref = REF.exec(attributes)?.[1];
  const name = written === undefined ? Option.some("") : readName(written);
  if (Option.isNone(name)) return undefined;
  const seen = { role, name: name.value };
  return ref === undefined ? { seen } : { ref, seen };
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

// The roles of a field that asks for a value, and of a choice, whose name is an answer.
const ASKS = new Set(["combobox", "listbox", "searchbox", "slider", "spinbutton", "textbox"]);
const ANSWERS = new Set(["checkbox", "option", "radio", "switch"]);
// Words that say only how to answer, as "Type your response" and "Select..." do.
const HOW =
  /^(?:(?:please )?(?:select|choose|pick)(?: (?:one|an? (?:option|answer)))?|(?:please )?(?:type|enter|write)(?: (?:your|an) (?:response|answer))?(?: here)?|your (?:response|answer)|required|optional|مطلوب|اختياري|[اإ]جابتك|(?:اكتب|[اأ]دخل)(?: [اإ]جابتك)?(?: هنا)?|اختر(?: خيارا)?|(?:يرجى|الرجاء) الاختيار)$/i;

/** `text` without the marks a page puts at a required question, or Arabic vowel marks. */
const unmarked = (text: string) => text.replaceAll(/\p{Mn}|[*✱ـ]/gu, "").trim();

/** Whether `words` are all in brackets, as "(city, country)" under a question tells how to answer. */
const bracketed = (words: string) => /^\([^()]*\)$/.test(unmarked(words));

/** Whether `words` say only how to answer. Words with an odd character stay, for the guard to see. */
export const tellsHow = (words: string) =>
  !holdsOdd(words) && (HOW.test(lessEnd(unmarked(words), /[.…]/)) || onlyHow(words));

/**
 * Whether what `written` says asks for nothing: a mark, a part of an answer, as "DD/MM/YYYY", or how
 * to answer. A Latin "i" in a Cyrillic word reads as its own letter, as the guard reads it.
 */
export function asksNothing(written: string): boolean {
  const words = withCyrillicI(written);
  if (holdsOdd(words)) return false;
  // A vowel some scripts write as a mark of its own stands inside a word of theirs.
  const parts = unmarked(words).match(/[\p{L}\p{N}\p{M}\p{Cf}]+/gu) ?? [];
  return bracketed(words) || tellsHow(words) || parts.every(isAnyPart);
}

/** The words `line` shows itself: its name and its text. A button's tell what it does. */
function wordsIn(line: string): string {
  const parts = partsOf(line);
  if (parts === undefined || parts.key.startsWith("/")) return "";
  const text = parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
  const { role, name } = elementOf(line)?.seen ?? { role: "", name: "" };
  return role === "button" ? "" : spaced(`${name} ${text}`);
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

const depthOf = (line: string | undefined) => (line ?? "").search(/\S/);

/**
 * The refs of the buttons that open a list, which no line of a read shows, each with whether the
 * page names it by more than what it holds, as that may be the answer it shows, or with the words of
 * its name that are not the answer.
 */
export type ListButtons = ReadonlyMap<string, boolean | string>;

/** The lines of a read, the element each shows, by its place, and its buttons that open a list. */
interface Read {
  readonly lines: readonly string[];
  readonly seenAt: ReadonlyMap<number, ElementLine>;
  readonly lists: ListButtons;
}

/** Whether `element` asks for a value, as a field and a button that opens a list do. */
const asksIn = ({ lists }: Read, element: ElementLine | undefined): boolean =>
  ASKS.has(element?.seen.role ?? "") || lists.has(element?.ref ?? "");

/** Whether the name of `field` does not say what it asks. */
const namelessIn = ({ lists }: Read, { ref = "", seen }: ElementLine): boolean =>
  asksNothing(seen.name) || lists.get(ref) === false;

/** The depth of the outermost line on the way from the field to the next one, or -1 with none. */
function reachOf(read: Read, { index, depth }: ElementLine): number {
  const { lines, seenAt } = read;
  let reach = Number.POSITIVE_INFINITY;
  for (let at = index + 1; at < lines.length; at += 1) {
    const here = depthOf(lines[at]);
    // The lines right under the field are its own.
    if (here === -1 || (here > depth && reach === Number.POSITIVE_INFINITY)) continue;
    reach = Math.min(reach, here);
    if (asksIn(read, seenAt.get(at))) return reach;
  }
  return -1;
}

interface Said {
  /** The words before a field, up to the field before it, in the nearest block that has any. */
  readonly words: readonly string[];
  /** The place of the field the search ended at. */
  readonly after?: number;
}

function saidBefore(read: Read, field: ElementLine): Said {
  // The lines before the field, the nearest first.
  const lined: { readonly depth: number; readonly words: string }[] = [];
  // A named field reads no words out of a block that holds another field, as they may name that one.
  const named = !namelessIn(read, field);
  const reach = named ? reachOf(read, field) : -1;
  let after: number | undefined;
  let [block, told] = [field.depth, false];
  for (let at = field.index - 1; at >= 0; at -= 1) {
    const line = read.lines[at] ?? "";
    const before = depthOf(line);
    if (before === -1) continue;
    const role = read.seenAt.get(at)?.seen.role ?? "";
    const asks = asksIn(read, read.seenAt.get(at));
    // An option is its list's, which comes before it.
    if (role === "option") continue;
    if (asks || ANSWERS.has(role)) {
      // The lines under that field are its own, as its value is, and so are those of its block.
      const own = before > block ? before : before + 1;
      while ((lined.at(-1)?.depth ?? -1) >= own) lined.pop();
      if (asks) after = at;
      break;
    }
    if (before < block) {
      // A line around the field ends its block, and says nothing beside it.
      if (told || reach >= before || (named && role === "iframe")) break;
      block = before;
      continue;
    }
    const words = wordsIn(line);
    told ||= named ? /[\p{L}\p{N}]/u.test(words) : !asksNothing(words);
    lined.push({ depth: before, words });
  }
  const words = lined.flatMap((line) => (line.words === "" ? [] : [line.words])).toReversed();
  return after === undefined ? { words } : { words, after };
}

/** What a field asks, by the words beside it or its name, and the groups around it. */
interface Asked {
  readonly words: string;
  readonly groups: readonly string[];
}

/** What the field before asks, unless a group with a name of its own starts after it. */
function inherited(before: Asked | undefined, groups: readonly string[]): string {
  if (before === undefined) return "";
  const starts = groups.some((name) => !asksNothing(name) && !before.groups.includes(name));
  return starts ? "" : before.words;
}

/** The options of the list `field`, or none where the read shows something else first in it. */
function optionsOf({ lines, seenAt }: Read, { index, depth }: ElementLine): readonly string[] {
  const options: string[] = [];
  for (let at = index + 1; depthOf(lines[at]) > depth; at += 1) {
    const seen = seenAt.get(at)?.seen;
    if (seen?.role === "option") options.push(seen.name);
    else if (options.length === 0) return [];
  }
  return options;
}

/**
 * The words beside `field` that its name does not show. Lever writes a question so, unlabelled. A
 * field that nothing names, right after another, asks what that one does (`asked`).
 */
function besideOf(
  read: Read,
  field: ElementLine,
  asked: ReadonlyMap<number, Asked>,
): Pick<Seen, "beside" | "own"> {
  const { words, after = -1 } = saidBefore(read, field);
  const { name, role, groups = [] } = field.seen;
  const nameless = namelessIn(read, field);
  // The words of a button keep an odd "i", which the guard holds there.
  const saysHow = (said: string) => tellsHow(role === "button" ? said : withCyrillicI(said));
  if (nameless && words.every(asksNothing)) {
    // Words in brackets may be the question, and "Number" the part it asks for.
    const own = words.filter((said) => unmarked(said) !== "" && !saysHow(said));
    const before = inherited(asked.get(after), groups);
    const said = spaced([before, ...own].join(" "));
    if (asksNothing(said) && !own.some(bracketed)) return {};
    const isList = field.seen.role === "combobox" && name === "" && own.length === 0;
    const asks = isList && isBirthDate(before) ? questionIn(optionsOf(read, field)) : undefined;
    return { beside: said, ...(asks === undefined ? {} : { own: asks }) };
  }
  const beside = words.filter((said) => !saysHow(said)).join(" ");
  if (beside === "" || groups.includes(beside)) return {};
  return !nameless && (words.length === 0 || shows(words, name)) ? {} : { beside };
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
    const said = besideOf(read, element, asked);
    const { name, groups = [] } = element.seen;
    const words = said.beside ?? (namelessIn(read, element) ? "" : name);
    asked.set(element.index, { words, groups });
    return { ...element, seen: { ...element.seen, ...said, ...insideOf(read, element) } };
  });
  return withUnder(read, shown);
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
