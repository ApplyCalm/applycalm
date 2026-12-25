// The heading over a group of fields, which tells what a field named "Number" or "Issued by" in the
// group is a part of (ARCHITECTURE §4.4). It counts for every field of its group, whatever stands
// between, until the next heading. A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { asksForOne, headsPrivate } from "./guard/id-parts.ts";
import { isBrief } from "./guard/private-words.ts";

/** A line of a read, as the search for a heading takes it. */
export interface HeadLine {
  readonly depth: number;
  /** A field, a choice as a radio button is, a button, words, or nothing of these. */
  readonly kind: "field" | "choice" | "button" | "words" | "none";
  /** The words it shows, or a control's name, "" for a field whose name says not what it asks. */
  readonly words: string;
  /** 1 to 6 for a heading, by its level. */
  readonly level?: number;
  /** Whether its words are its name as a group, which is the legend of what it holds. */
  readonly group?: boolean;
}

// How far down an outline each stands: a page's title, the other headings by their level, a legend,
// and a plain line.
const TITLE = 1;
const LEGEND = 7;
const LINE = 8;
const NONE = Number.POSITIVE_INFINITY;

/** A line with what the search asks of it, found once as many fields may stand under it. */
interface Known extends HeadLine {
  /** Its words with no space, mark or capital. */
  readonly plain: string;
  readonly rank: number;
  /** Whether it may start a group, and so end the one before. */
  readonly starts: boolean;
  /** Whether its words head an ID or something else of the person's. */
  readonly heads: boolean;
}

/** What the lines up to one hold: the highest rank of those that head, and the least depth. */
interface Above {
  readonly rank: number;
  readonly depth: number;
}

function aboveEach(lines: readonly Known[]): Above[] {
  let above: Above = { rank: NONE, depth: NONE };
  return lines.map(({ heads, rank, depth }) => {
    above = {
      rank: heads ? Math.min(above.rank, rank) : above.rank,
      depth: depth === -1 ? above.depth : Math.min(above.depth, depth),
    };
    return above;
  });
}

// A longer line is a text to read, which heads no fields.
const MOST_WORDS = 8;
const MOST_LETTERS = 60;
const isShort = (words: string): boolean =>
  words.length <= MOST_LETTERS && words.trim().split(/\s+/).length <= MOST_WORDS;

/** Whether a plain line of `words` is a few words or a short question, and no sentence. */
const startsGroup = (words: string): boolean =>
  !/[.。]\s*$/.test(words) && (isBrief(words) || (isShort(words) && /[?？؟]\s*$/.test(words)));

function knownOf(line: HeadLine): Known {
  const { kind, words, level, group } = line;
  const plain = words.replaceAll(/[^\p{L}\p{M}\p{N}]/gu, "").toLowerCase();
  const rank = level ?? (group === true ? LEGEND : LINE);
  const says = kind === "words" && plain !== "";
  return {
    ...line,
    plain,
    rank,
    starts: says && (rank < LINE || startsGroup(words)),
    heads: says && (rank < LINE || isShort(words)) && headsPrivate(words),
  };
}

/** Where the search stands, which goes up from the field a line at a time. */
interface Search {
  /** The depth of the block it is in, one that holds the field. */
  block: number;
  /**
   * The headings passed with no field before them yet. Until one is, each may head a part of the
   * group above it.
   */
  readonly open: Known[];
  /** The highest rank of a heading, a line left out, that ended the group above it, and of any. */
  ended: number;
  any: boolean;
  /** Whether a plain line of this block ended the group above it. */
  line: boolean;
  /** The control last passed, and how many of `open` stand below it. */
  below: Known;
  passed: number;
  /** The words above that control that may be parts of its label, run together, or none past it. */
  run: string | undefined;
  /** What the part of the block it is in holds, as far as read. */
  part: { field: boolean; choice: boolean; starts: Known[] };
}

const newPart = (): Search["part"] => ({ field: false, choice: false, starts: [] });

/** What `line`, the next words above the control `below`, are to that control. */
function toBelow(search: Search, { plain }: Known): "label" | "question" | "none" {
  const { below, run: before } = search;
  if (plain === below.plain) return "label";
  if (before === undefined) return "none";
  const run = `${plain}${before}`;
  const whole = below.plain !== "" && run.includes(below.plain);
  const part = below.plain !== "" && below.plain.endsWith(run);
  search.run = part && !whole ? run : undefined;
  if (whole || part) return "label";
  return before === "" && (below.plain === "" || below.kind === "choice") ? "question" : "none";
}

/** Whether a heading that starts another group stands between the field and `line`. */
const isEnded = ({ any, ended, line: byLine }: Search, { rank }: Known): boolean =>
  // A page's title heads every group of the page, so any heading of a group ends it.
  rank === TITLE ? any : ended <= rank || (rank === LINE && byLine);

/** Whether no line of those `above` can head the group any more, so a long page is not read through. */
const isDone = ({ any, ended, line, block }: Search, above: Above | undefined): boolean =>
  above === undefined ||
  above.rank === NONE ||
  (any && ended <= above.rank) ||
  (line && above.rank === LINE && above.depth >= block);

/** Reads `line`, and tells whether its words head the group of the field. */
function readWords(search: Search, line: Known): boolean {
  if (line.plain === "") return false;
  const is = toBelow(search, line);
  if (is === "label") {
    // What stands between a label and its control says how to answer.
    search.open.length = Math.min(search.open.length, search.passed);
    search.part.starts = [];
    return false;
  }
  // Words with a field after them in their own block head that block's fields alone.
  if (search.part.field) return false;
  if (line.heads && !isEnded(search, line)) {
    // The question of a field with no name is that field's own, as "Passport number" is.
    const own = is === "question" && search.below.kind !== "choice" && asksForOne(line.words);
    if (!own) return true;
  }
  if (is === "none" && line.starts) search.part.starts.push(line);
  return false;
}

/** Passes the control `line`. */
function readControl(search: Search, line: Known): void {
  const { open, part } = search;
  if (line.kind === "choice") {
    part.choice = true;
    // The words after a box or a radio button are its label, and start no group.
    const last = open.at(-1);
    const labels = last !== undefined && (line.plain === "" || last.plain === line.plain);
    if (labels && open.length > search.passed) open.pop();
  }
  if (line.kind === "field") {
    part.field = true;
    for (const { rank } of open) {
      if (rank === LINE) search.line = true;
      else search.ended = Math.min(search.ended, rank);
      search.any = true;
    }
    open.length = 0;
  }
  search.below = line;
  search.run = "";
  search.passed = open.length;
}

/** Ends the part of the block the search was in, whose headings head what comes after it. */
function endPart(search: Search): void {
  const { field, choice, starts } = search.part;
  // The words of a part with choices alone are their question.
  if (!field && !choice) search.open.push(...starts);
  search.part = newPart();
}

/** Goes out to the block of depth `depth`. A plain line in a block ends no group outside it. */
function goOut(search: Search, depth: number): void {
  search.block = depth;
  search.line = false;
  for (const [at, line] of search.open.entries())
    if (line.rank === LINE) search.open[at] = { ...line, rank: NONE };
}

const searchFrom = (field: Known): Search => ({
  block: field.depth,
  open: [],
  ended: NONE,
  any: false,
  line: false,
  below: field,
  passed: 0,
  run: "",
  part: newPart(),
});

/** The words that head the group of the field at `at`, if they are of the person's own things. */
function headOver(
  lines: readonly Known[],
  above: readonly Above[],
  at: number,
): string | undefined {
  const field = lines[at];
  if (field === undefined) return undefined;
  const search = searchFrom(field);
  for (let index = at - 1; !isDone(search, above[index]); index -= 1) {
    const line = lines[index];
    if (line === undefined || line.depth === -1) continue;
    const around = line.depth < search.block;
    if (around) goOut(search, line.depth);
    if (around && line.group !== true) continue;
    if (line.kind === "words" && readWords(search, line)) return line.words;
    if (line.kind !== "words" && line.kind !== "none") readControl(search, line);
    if (line.depth === search.block) endPart(search);
  }
  return undefined;
}

/**
 * Finds the words over the group of the field at a place of `read` that name an ID or ask for what
 * only the person gives, or nothing where another heading or none is over it.
 */
export function headsIn(read: readonly HeadLine[]): (at: number) => string | undefined {
  const lines = read.map(knownOf);
  const above = aboveEach(lines);
  return (at) => headOver(lines, above, at);
}
