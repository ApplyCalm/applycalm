// The heading over a group of fields, which tells what a field named "Number" or "Issued by" in the
// group is a part of (ARCHITECTURE §4.4). The read is gone through once, from its top, and each
// block of it keeps the headings that hold there. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { asksForOne, headsPrivate, isIdAlone, isPartOfId, namesATopic } from "./guard/id-parts.ts";
import { answerEachOther, asksForParts, namesAJob, onlyMentions } from "./guard/mentions.ts";
import { UNSPACED } from "./guard/private-words.ts";

/** A line of a read, as the search for a heading takes it. */
export interface HeadLine {
  /** -1 for a line that shows nothing. */
  readonly depth: number;
  /** A field, a choice as a radio button is, a button, words, or nothing of these. */
  readonly kind: "field" | "choice" | "button" | "words" | "none";
  /** The words it shows, or a control's name, "" for a field whose name says not what it asks. */
  readonly words: string;
  /** 1 to 6 for a heading, by its level. */
  readonly level?: number;
  /** A fieldset, or another named part of a page, whose words are its name, a frame or a list. */
  readonly holds?: "fieldset" | "part" | "frame" | "list";
}

// How far down an outline each stands: a page's title, the other headings by their level, a
// fieldset's legend, and a plain line.
const TITLE = 1;
const LEGEND = 7;
const LINE = 8;

// A longer line is a text to read, which heads no fields.
const MOST_WORDS = 8;
// The same for a language that puts no space between words.
const MOST_LETTERS = 60;
const isShort = (words: string): boolean =>
  words.trim().split(/\s+/).length <= MOST_WORDS &&
  (!UNSPACED.test(words) || Array.from(words).length <= MOST_LETTERS);

// A longer line still heads the fields it asks for, up to a paragraph.
const MOST_ASKING = 25;
const MOST_LETTERS_ASKING = 150;
const isLongAsking = (words: string): boolean =>
  words.trim().split(/\s+/).length <= MOST_ASKING &&
  (!UNSPACED.test(words) || Array.from(words).length <= MOST_LETTERS_ASKING) &&
  asksForParts(words);

/** Whether words may head fields, by their length and what they ask for. Others are a text to read. */
export const mayHead = (words: string): boolean => isShort(words) || isLongAsking(words);

const asks = (words: string): boolean => /[?？؟]\s*$/.test(words);

/**
 * Whether a plain line of `words` names a group: a short question, or a short title that names what
 * a form asks of besides an ID. Any other, as "Digits only" and "0/10", may tell how to fill the
 * ID's own fields.
 */
const startsGroup = (words: string): boolean =>
  !/[.。]\s*$/.test(words) &&
  isShort(words) &&
  (asks(words) || namesATopic(words)) &&
  !isPartOfId(words);

/** What a field names of an ID: nothing, only a day, a month, a year or a date, a number, or more. */
export type PartKind = "none" | "bare" | "number" | "part";

/**
 * How much words that name an ID hold of the fields after them: each part of it, all but a bare
 * date, or only what no other thing has, as a series and an issuer.
 */
type Grip = "all" | "most" | "few";
const HOLDS: Readonly<Record<Grip, readonly PartKind[]>> = {
  all: ["bare", "number", "part"],
  most: ["number", "part"],
  few: ["part"],
};

/**
 * What words are to the control after them, or to the choice right before them: its label or a hint
 * at how to answer it, that label once more, a part of its label or words that hold its name, the
 * question of a field with no name or of some choices, the words after a choice with no name, or
 * none of these.
 */
type Tie = "label" | "again" | "piece" | "question" | "choices" | "after" | "none";

const plainOf = (words: string): string =>
  words.replaceAll(/[^\p{L}\p{M}\p{N}]/gu, "").toLowerCase();

/** The control the search for ties last passed, on its way up, and the words since. */
interface Below {
  readonly kind: HeadLine["kind"];
  readonly plain: string;
  /** The words above it that may be parts of its label, run together, or none past it. */
  run: string | undefined;
  /** Whether its label was the last line passed, or came before that, or is still to come. */
  named: "last" | "past" | "to come";
  /** The places of the words above it, the nearest first. */
  above: number[];
}

/** What the words `plain`, the next above the control `below`, are to it. */
function tieTo(below: Below, plain: string): Tie {
  const isSame = plain === below.plain;
  if (below.named !== "to come") {
    if (!isSame) below.named = "past";
    return below.named === "last" ? "again" : "none";
  }
  if (isSame) {
    below.named = "last";
    return "label";
  }
  if (below.run === undefined) return "none";
  const before = below.run;
  const run = `${plain}${before}`;
  const whole = below.plain !== "" && run.includes(below.plain);
  const part = below.plain !== "" && below.plain.endsWith(run);
  below.run = part && !whole ? run : undefined;
  if (whole || part) return "piece";
  if (before !== "") return "none";
  if (below.kind === "choice") return "choices";
  return below.plain === "" ? "question" : "none";
}

/** Ties the words right after the choice `line` to it, as its label or as what may be. */
function tieAfter(read: readonly HeadLine[], ties: Tie[], line: HeadLine, below: Below): void {
  const at = below.above.at(-1);
  const words = at === undefined ? undefined : read[at];
  if (at === undefined || words === undefined || words.level !== undefined) return;
  const plain = plainOf(line.words);
  if (plain === plainOf(words.words)) ties[at] = "label";
  // The words after a box with no name may be its own, or a heading's.
  if (plain === "" && words.depth === line.depth && (ties[at] === "none" || ties[at] === "choices"))
    ties[at] = "after";
}

/** What the words of each line are to the controls around them. */
function tiesOf(read: readonly HeadLine[]): Tie[] {
  const ties = read.map((): Tie => "none");
  let below: Below = { kind: "none", plain: "", run: undefined, named: "to come", above: [] };
  for (const [index, line] of [...read.entries()].toReversed()) {
    const plain = plainOf(line.words);
    if (line.kind === "words" && plain !== "") {
      const tie = below.kind === "none" ? "none" : tieTo(below, plain);
      ties[index] = tie;
      below.above.push(index);
      if (tie !== "label" && tie !== "piece") continue;
      // What stands between a label and its control says how to answer.
      for (const at of below.above.slice(0, -1)) ties[at] = "label";
      below.above = [index];
    } else if (line.kind !== "words" && line.kind !== "none") {
      if (line.kind === "choice") tieAfter(read, ties, line, below);
      below = { kind: line.kind, plain, run: "", named: "to come", above: [] };
    }
  }
  return ties;
}

/** Words that name an ID, over the fields of a block. */
interface Head {
  readonly words: string;
  readonly rank: number;
  /** Its place in the read, the block it stands in, and the frame. */
  readonly at: number;
  readonly block: number;
  readonly frame: number;
  readonly grip: Grip;
}

/** Words that head what comes after them, or end what the words before them head. */
interface Title {
  readonly words: string;
  readonly rank: number;
  readonly at: number;
  readonly starts: boolean;
  readonly heads: boolean;
  /** Any but "all" lasts only until the next title. */
  readonly grip: Grip;
}

/** A block of the read: the lines under one line. */
interface Block {
  readonly depth: number;
  /** The places of the line it is under and of the frame it is in. */
  readonly at: number;
  readonly frame: number;
  readonly isFrame: boolean;
  /** Whether it is in a list with no field or choice, as the steps of a form are, whose lines head nothing. */
  readonly isQuiet: boolean;
  heads: readonly Head[];
  /** The titles in it, which head what comes after it when no field of its own does. */
  readonly titles: Title[];
  /** The name of the fieldset it is, when that names an ID. */
  readonly legend?: Title;
}

/** Where the walk stands: the blocks around the line, and the places of the last field and choice. */
interface Walk {
  readonly blocks: Block[];
  field: number;
  choice: number;
}

/** Whether `title` in `block` ends the group of `head`. */
function endsGroup(walk: Walk, block: Block, title: Title, head: Head): boolean {
  // A frame's own titles come before those of the page around it.
  if (head.grip !== "all" || head.frame !== block.frame) return true;
  // A fieldset is of what its legend names from its start to its end.
  if (head.rank === LEGEND) return false;
  if (title.rank < LEGEND && title.rank <= head.rank) return true;
  // With no field between the two, the second may head a part of what the first does.
  if (walk.field < head.at) return false;
  if (head.rank === TITLE) return true;
  if (title.rank === LINE) return head.rank === LINE && head.block === block.at;
  return title.rank <= head.rank;
}

/** Puts `title` into `block`, for the lines after it there. */
function put(walk: Walk, block: Block, title: Title): void {
  const { words, rank, at, grip } = title;
  if (title.starts)
    block.heads = block.heads.filter((head) => !endsGroup(walk, block, title, head));
  if (title.heads) {
    const head = { words, rank, at, grip, block: block.at, frame: block.frame };
    // The last of a kind in a block holds for as long as those before it do.
    const kept = block.heads.filter(
      (one) => one.block !== block.at || one.rank !== rank || one.grip !== grip,
    );
    block.heads = [...kept, head];
  }
  block.titles.push(title);
}

/** Leaves the innermost block, whose last titles head what comes after it. */
function leave(walk: Walk, block: Block): void {
  walk.blocks.pop();
  const around = walk.blocks.at(-1);
  if (around === undefined || block.isFrame) return;
  for (const title of block.titles) {
    if (title.at < walk.field) continue;
    // The words over choices alone are their question.
    if (title.rank >= LEGEND && !title.heads && title.at < walk.choice) continue;
    put(walk, around, title);
  }
  if (block.legend !== undefined && block.at > walk.field) put(walk, around, block.legend);
}

/** What words say by themselves, told once for each, as a page may show the same words many times. */
interface Said {
  /** Whether they name an ID or ask for something else of the person's, and for one answer. */
  readonly heads: boolean;
  readonly asksOne: boolean;
  /** Whether they start a group as a plain line. */
  readonly starts: boolean;
  /** Whether as a plain line they only mention the ID, and whether they are a job's title. */
  readonly mentions: boolean;
  readonly isJob: boolean;
  /** Whether a plain line of theirs may head fields, by its length and what it asks for. */
  readonly mayHead: boolean;
}

function reader(): (words: string) => Said {
  const known = new Map<string, Said>();
  return (words) => {
    const told = known.get(words);
    if (told !== undefined) return told;
    const isId = isIdAlone(words);
    const heads = isId || headsPrivate(words);
    const said = {
      heads,
      asksOne: isId || asksForOne(words),
      starts: startsGroup(words),
      mentions: heads && onlyMentions(words),
      isJob: heads && namesAJob(words),
      mayHead: heads && mayHead(words),
    };
    known.set(words, said);
    return said;
  };
}

/** What the lines around each say, so a Yes and a No are known for the answers to a question. */
interface Around {
  /** Whether a line is one of the two. */
  readonly isAnswer: (at: number) => boolean;
  /** Whether the two come right after a line. */
  readonly isAnswered: (at: number) => boolean;
}

function aroundIn(read: readonly HeadLine[]): Around {
  // The words of each line and choice, a choice's name and its label once, and "" for a field.
  const said: string[] = [];
  const places = read.map(({ kind, words }) => {
    const shown = kind === "words" || kind === "choice" ? words : "";
    if (plainOf(shown) !== "" && plainOf(shown) !== plainOf(said.at(-1) ?? "")) said.push(shown);
    else if (kind === "field" && said.at(-1) !== "") said.push("");
    return said.length - 1;
  });
  const pair = (one: number, other: number) => answerEachOther(said[one] ?? "", said[other] ?? "");
  return {
    isAnswer: (at) => {
      const place = places[at] ?? -1;
      return pair(place, place - 1) || pair(place, place + 1);
    },
    isAnswered: (at) => {
      const place = places[at] ?? -1;
      const [first = "", second = "", ...more] = (said[place + 1] ?? "").trim().split(/\s+/);
      const inOne = more.length === 0 && answerEachOther(first, second);
      return inOne || pair(place + 1, place + 2);
    },
  };
}

/** Where a line that may be a title stands. */
interface Place {
  readonly at: number;
  readonly tie: Tie;
  /** Whether no field comes before it, as none does before the page's own title. */
  readonly isFirst: boolean;
}

/** How much `line` holds as a head, by what it says and where it stands. */
function gripOf(line: HeadLine, place: Place, said: Said, around: Around): Grip {
  const { level, holds } = line;
  const isLine = level === undefined && holds === undefined;
  const isTitle = place.isFirst || level === TITLE || (holds !== undefined && holds !== "fieldset");
  if ((isTitle && said.isJob) || (isLine && said.mentions)) return "few";
  if (!isLine) return "all";
  const isQuestion = place.tie === "question" || place.tie === "choices";
  const isChosen = (isQuestion && asks(line.words)) || around.isAnswered(place.at);
  return isChosen || place.tie === "after" ? "most" : "all";
}

// What a line is that says what one field asks.
const OF_ONE_FIELD: ReadonlySet<Tie> = new Set(["label", "again", "piece", "question"]);

/** The title that `line` is, if it heads or ends a group. */
function titleOf(line: HeadLine, place: Place, said: Said, around: Around): Title | undefined {
  const { words, level, holds } = line;
  const { at, tie } = place;
  const legend = holds === undefined ? LINE : LEGEND;
  const rank = level ?? legend;
  if ((tie === "label" && rank === LINE) || plainOf(words) === "") return undefined;
  const heads =
    (rank < LINE || said.mayHead) &&
    said.heads &&
    // A field's own question asks for that one answer, as "Passport number" does.
    !(said.asksOne && OF_ONE_FIELD.has(tie)) &&
    !(rank === LINE && around.isAnswer(at));
  const grip = heads ? gripOf(line, place, said, around) : "all";
  const starts = rank < LINE || (grip === "all" && tie === "none" && said.starts);
  return heads || starts ? { words, rank, at, starts, heads, grip } : undefined;
}

/** Opens the block under `line`, at `at`, where the words over it hold and so does its own name. */
function enter(walk: Walk, line: HeadLine, at: number, { title, isQuiet }: Entered): void {
  const around = walk.blocks.at(-1);
  if (around === undefined) return;
  const isFrame = line.holds === "frame";
  const legend = line.holds === "fieldset" && title?.heads === true ? title : undefined;
  const block: Block = {
    depth: line.depth,
    at,
    isFrame,
    frame: isFrame ? at : around.frame,
    isQuiet: around.isQuiet || isQuiet,
    heads: around.heads,
    titles: [],
    // Once it is closed with no field in it, it asked for a choice or a file.
    ...(legend === undefined
      ? {}
      : { legend: { ...legend, starts: false, grip: legend.grip === "few" ? "few" : "most" } }),
  };
  walk.blocks.push(block);
  if (title === undefined) return;
  put(walk, block, title);
  // A named part of a page, as a form, may hold more groups, as the page under its title does.
  if (line.holds !== "fieldset")
    block.heads = block.heads.map((head) => (head.at === at ? { ...head, rank: TITLE } : head));
  block.titles.length = 0;
}

interface Entered {
  readonly title: Title | undefined;
  readonly isQuiet: boolean;
}

/** The places of the lists of `read` that hold a field or a choice. */
function listsWithFields(read: readonly HeadLine[]): ReadonlySet<number> {
  const found = new Set<number>();
  let open: { readonly at: number; readonly depth: number }[] = [];
  for (const [at, { depth, kind, holds }] of read.entries()) {
    if (depth === -1) continue;
    open = open.filter((list) => list.depth < depth);
    if (holds === "list") open.push({ at, depth });
    if (kind !== "field" && kind !== "choice") continue;
    for (const list of open) found.add(list.at);
    open = [];
  }
  return found;
}

/** The words that name an ID and hold at each line of `read`. */
function headsAtEach(read: readonly HeadLine[]): (readonly Head[])[] {
  const ties = tiesOf(read);
  const withFields = listsWithFields(read);
  const page: Block = {
    depth: -1,
    at: -1,
    isFrame: false,
    frame: -1,
    isQuiet: false,
    heads: [],
    titles: [],
  };
  const walk: Walk = { blocks: [page], field: -1, choice: -1 };
  const saidBy = reader();
  const around = aroundIn(read);
  return read.map((line, at) => {
    if (line.depth === -1) return [];
    let block = walk.blocks.at(-1) ?? page;
    while (block !== page && block.depth >= line.depth) {
      leave(walk, block);
      block = walk.blocks.at(-1) ?? page;
    }
    const { heads } = block;
    if (line.kind === "field") walk.field = at;
    if (line.kind === "choice") walk.choice = at;
    const place = { at, tie: ties[at] ?? "none", isFirst: walk.field === -1 };
    const isTitle = line.kind === "words" && !block.isQuiet;
    const title = isTitle ? titleOf(line, place, saidBy(line.words), around) : undefined;
    if (line.holds === undefined && title !== undefined) put(walk, block, title);
    enter(walk, line, at, {
      title: line.holds === undefined ? undefined : title,
      isQuiet: line.holds === "list" && !withFields.has(at),
    });
    return heads;
  });
}

/**
 * Finds the words over the group of the field at a place of `read` that name an ID or ask for what
 * only the person gives, or nothing where another heading or none is over it. What the field names
 * of an ID says which of them count, as a question that a choice answers, "Do you have a passport?",
 * holds no bare date and a job's title no number.
 */
export function headsIn(
  read: readonly HeadLine[],
): (at: number, kind: PartKind) => string | undefined {
  const heads = headsAtEach(read);
  return (at, kind) => heads[at]?.findLast(({ grip }) => HOLDS[grip].includes(kind))?.words;
}

/**
 * The words of `read` right before each control, back to the control before it, by its place. A
 * button, as one for help, and a mark that is no word may stand between a label and its field.
 */
export function wordsBeforeEach(read: readonly HeadLine[]): ReadonlyMap<number, readonly string[]> {
  const before = new Map<number, readonly string[]>();
  let words: string[] = [];
  for (const [at, line] of read.entries())
    if (line.kind === "words" && /[\p{L}#№]/u.test(line.words)) words.push(line.words);
    else if (line.kind === "field" || line.kind === "choice") {
      before.set(at, words);
      words = [];
    }
  return before;
}
