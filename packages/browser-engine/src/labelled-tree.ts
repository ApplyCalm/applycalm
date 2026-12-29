// How a control the page hides reads in the agent's read, and where it stands there: at the label,
// the button or the link the page draws for it (labelled.ts).
import { elementLinesOf, elementsOf, readFrom, type Seen } from "./elements.ts";
import { partsOf } from "./read-line.ts";
import { GROUP_ROLES } from "./read-roles.ts";

/** A control the page hides, as a read shows it. */
export interface HiddenControl {
  /** Nothing for one only the person fills, which the agent acts on in no way. */
  readonly ref?: string | undefined;
  readonly role: string;
  readonly name: string;
  /** What it says of itself, as "checked" and "required". */
  readonly marks: readonly string[];
}

/**
 * Where a control stands: `first` or `last` of what the line `line` holds, `after` all of that
 * line, or `instead` of it. The line -1 is the page, which holds every line.
 */
export interface Place {
  readonly line: number;
  readonly how: "first" | "last" | "after" | "instead";
}

export interface Placed {
  readonly control: HiddenControl;
  readonly place: Place;
}

// Playwright puts a key that holds one of these in single quotes (Playwright 1.66).
const NEEDS_QUOTES = /:(?:\s|$)|\s#|[{}`]/;

/** The line of `control`, as Playwright writes one of a control it can see. */
export function controlLine({ ref, role, name, marks }: HiddenControl): string {
  const named = ref === undefined ? marks : [...marks, `ref=${ref}`];
  const attributes = named.map((one) => ` [${one}]`).join("");
  const key = `${role} ${JSON.stringify(name)}${attributes}`;
  return `- ${NEEDS_QUOTES.test(key) ? `'${key.replaceAll("'", "''")}'` : key}`;
}

/** A line of a read: its place, the place past the last line under it, and the element it shows. */
export interface TreeLine {
  readonly index: number;
  readonly end: number;
  readonly depth: number;
  readonly ref?: string | undefined;
  /** "" for a line that shows no element, as a link's address. */
  readonly role: string;
  /** The name of the group it shows, when it is one that names what it holds. */
  readonly group?: string | undefined;
}

/** Every line of `tree`. */
export function linesOf(tree: string): TreeLine[] {
  const lines = tree.split("\n");
  const seenAt = new Map(elementLinesOf(tree).map((element) => [element.index, element]));
  const ends = lines.map(() => lines.length);
  const open: { readonly index: number; readonly depth: number }[] = [];
  const depths = lines.map((line) => line.search(/\S/));
  for (const [index, depth] of depths.entries()) {
    if (depth === -1) continue;
    for (let last = open.at(-1); last !== undefined && last.depth >= depth; last = open.at(-1)) {
      ends[last.index] = index;
      open.pop();
    }
    open.push({ index, depth });
  }
  return depths.map((depth, index) => {
    const { ref, seen } = seenAt.get(index) ?? {};
    const { role = "", name = "" } = seen ?? {};
    const group = GROUP_ROLES.has(role) && name !== "" ? name : undefined;
    return { index, end: ends[index] ?? lines.length, depth, ref, role, group };
  });
}

/**
 * The lines `around` holds that have a ref, the outermost ones, in order. Those in a frame whose
 * own line has none are left out, as they are of another page.
 */
export function refsIn(lines: readonly TreeLine[], around: TreeLine | undefined): TreeLine[] {
  const found: TreeLine[] = [];
  const end = around?.end ?? lines.length;
  for (let at = (around?.index ?? -1) + 1; at < end;) {
    const line = lines[at];
    if (line === undefined || (line.ref === undefined && line.role !== "iframe")) at += 1;
    else {
      if (line.ref !== undefined) found.push(line);
      at = line.end;
    }
  }
  return found;
}

/** Where an element stands: its own line, or the lines with a ref around it and at its sides. */
export interface Spot {
  readonly own?: TreeLine;
  readonly around?: TreeLine | undefined;
  readonly before?: TreeLine | undefined;
  readonly after?: TreeLine | undefined;
  /** The names of the groups the page has it in, the outermost first. */
  readonly groups?: readonly string[] | undefined;
}

// A page's own words may stand apart in other places than Playwright writes them.
const squashed = (name: string): string => name.replaceAll(/\s/g, "");

/** Where in `lines` a control with no line of its own goes: the line that holds it, and the one before. */
interface Stretch {
  readonly holder: TreeLine | undefined;
  readonly before: TreeLine | undefined;
  readonly end: number;
}

/**
 * The part of the read `spot` leaves for its control. A group that takes no room has a line with
 * no ref, which no line with one tells of, so the names of the page's groups say whether the
 * control stands in it.
 */
function stretchOf(lines: readonly TreeLine[], spot: Spot): Stretch {
  const { around, before, after, groups = [] } = spot;
  const end = after?.index ?? around?.end ?? lines.length;
  const near = lines
    .slice((around?.index ?? -1) + 1, end)
    .filter((line) => line.group !== undefined && line.ref === undefined)
    .filter((line) => line.end >= (before?.end ?? 0));
  const names = groups.map(squashed).toReversed();
  const holder = names
    .map((name) => near.findLast(({ group = "" }) => squashed(group) === name))
    .find((line) => line !== undefined);
  const first = holder?.index ?? around?.index ?? -1;
  const inside = before !== undefined && before.index > first ? before : undefined;
  // The line before may stand in another group, all of which the control then comes after.
  const other = inside && near.find((line) => line.index > first && line.index < inside.index);
  return {
    holder: holder ?? around,
    before: other ?? inside,
    end: Math.min(end, holder?.end ?? end),
  };
}

/** The place of a control of `role` that is drawn at `spot`, whose own line may hold a choice. */
export function placeAt(lines: readonly TreeLine[], spot: Spot, role: string): Place {
  const { own } = spot;
  // A button holds the words it says, so a file field stands after it.
  if (own !== undefined) return { line: own.index, how: role === "button" ? "after" : "first" };
  const { holder, before, end } = stretchOf(lines, spot);
  const under = holder?.index ?? -1;
  const between = lines.slice(before?.end ?? under + 1, end).filter(({ depth }) => depth !== -1);
  // The words after the line before are the label's, or stand before it.
  const other = between.findIndex((line) => !["", "text"].includes(line.role));
  const words = between.slice(0, other === -1 ? undefined : other).at(-1) ?? before;
  if (words !== undefined) return { line: words.index, how: "after" };
  // A line that holds no other may hold words of its own, which come first.
  return { line: under, how: holder?.end === under + 1 ? "last" : "first" };
}

/**
 * The place of a control that is in the tree at `spot` with no ref, as the `nth` of `of` there:
 * the line of its role with no ref, or nothing when not as many stand there. An input holds no
 * line, so one that does is another control's.
 */
export function twinPlace(
  lines: readonly TreeLine[],
  spot: Spot,
  { role, nth, of }: { readonly role: string; readonly nth: number; readonly of: number },
): Place | undefined {
  const start = spot.before?.end ?? (spot.around?.index ?? -1) + 1;
  const end = spot.after?.index ?? spot.around?.end ?? lines.length;
  const twins = lines
    .slice(start, end)
    .filter((line) => line.ref === undefined && line.role === role && line.end === line.index + 1);
  const twin = twins.length === of ? twins[nth] : undefined;
  return twin === undefined ? undefined : { line: twin.index, how: "instead" };
}

/** `line` as the head of the lines under it, and the words it held itself as one of those. */
export function opened(
  line: string,
  depth: number,
): { readonly head: string; readonly words: string[] } {
  const parts = partsOf(line);
  if (parts === undefined || parts.tail === ":") return { head: line, words: [] };
  const head = `${line.slice(0, line.length - parts.tail.length)}:`;
  const words = parts.tail === "" ? [] : [`${" ".repeat(depth + 2)}- text${parts.tail}`];
  return { head, words };
}

/**
 * `placed` with no ref for the controls `theirs` names, which only the person fills. A read hides
 * whether a control with no ref is on (values.ts).
 */
export const withoutRefs = (placed: readonly Placed[], theirs: ReadonlySet<string>): Placed[] =>
  placed.map(({ control, place }) => {
    const { ref, ...rest } = control;
    return ref !== undefined && theirs.has(ref) ? { control: rest, place } : { control, place };
  });

/** `tree` with each control of `placed` in its place, those of one place in the order given. */
export function withControls(tree: string, placed: readonly Placed[]): string {
  if (placed.length === 0) return tree;
  const lines = linesOf(tree);
  const texts = tree.split("\n");
  const firsts = new Map<number, string[]>();
  // The lines to write before each line, the deepest first, as they end what stands before it.
  const befores = new Map<number, { readonly depth: number; readonly text: string }[]>();
  for (const { control, place } of placed) {
    const { line: at, how } = place;
    const line = lines[at] ?? { depth: -2, end: lines.length };
    const depth = how === "first" || how === "last" ? line.depth + 2 : line.depth;
    const text = `${" ".repeat(depth)}${controlLine(control)}`;
    if (how === "instead") texts[at] = text;
    else if (how === "first") firsts.set(at, [...(firsts.get(at) ?? []), text]);
    else befores.set(line.end, [...(befores.get(line.end) ?? []), { depth, text }]);
  }
  const holding = new Set(
    placed.flatMap(({ place }) => (["first", "last"].includes(place.how) ? [place.line] : [])),
  );
  const written = [...(firsts.get(-1) ?? [])];
  for (const [index, text] of [...texts, undefined].entries()) {
    const ended = (befores.get(index) ?? []).toSorted((one, two) => two.depth - one.depth);
    written.push(...ended.map((each) => each.text));
    if (text === undefined) continue;
    const { head, words } = holding.has(index)
      ? opened(text, lines[index]?.depth ?? 0)
      : { head: text, words: [] };
    written.push(head, ...(firsts.get(index) ?? []), ...words);
  }
  return written.filter((line) => line.trim() !== "").join("\n");
}

/**
 * Each element of `tree` with a ref, as `elementsOf` gives them. The words beside a field are those
 * of `before`, the read without the controls its page hides, as one of these between a question and
 * its field would part the two, and the guard would not know the field for the person's. So are the
 * words over its group.
 */
export function seenWith(tree: string, before: string): ReadonlyMap<string, Seen> {
  const asked = elementsOf(before);
  const elements = new Map(
    [...elementsOf(tree)].map((each): [string, Seen] => {
      const [ref, { beside: _parted, own: _asks, under: over, ...seen }] = each;
      const shown = asked.get(ref);
      const { beside, own } = shown ?? {};
      const under = shown === undefined ? over : shown.under;
      return [
        ref,
        {
          ...seen,
          ...(beside === undefined ? {} : { beside }),
          ...(own === undefined ? {} : { own }),
          ...(under === undefined ? {} : { under }),
        },
      ];
    }),
  );
  return readFrom(elements, before);
}
