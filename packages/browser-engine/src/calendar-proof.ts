// Proves which part of a calendar is the arrow that turns it a month on or back. A part is one only
// when it came with the calendar, when all that is written on it, in it and around it is known and
// says so, and when the calendar holds nothing of a form. Where a part stands or points proves
// nothing, as that turns round from right to left. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { saysTitle } from "./calendar-title.ts";
import { arrowWords, isAside, marksSay, type Says, type Way } from "./calendar-words.ts";
import { doesMore } from "./guard/steps.ts";

/**
 * A part of a calendar as its page wrote it (calendar-parts.ts), in the order of the page. The first
 * is the calendar, which is the smallest part that holds its title and all its days, or the part
 * around it. Parts that say only the number of a day are left out.
 */
export interface Piece {
  /** The place of the part around it in the list, or -1 for the first. */
  readonly around: number;
  /** The words that stand in it and in none of its parts. */
  readonly text: string;
  /** Its names for a person who can't see it. */
  readonly names: string;
  /** What its page wrote on it for its own scripts and styles. */
  readonly marks: string;
  /** Whether it is a button or a link. */
  readonly presses: boolean;
  readonly shows: boolean;
  /** Whether it is a button or a link that stood there before the box had the focus. */
  readonly stood: boolean;
  /** Whether it stands in the part that holds all the days, or is that part. */
  readonly inDays: boolean;
  /** Whether it is the calendar's title, or holds it. */
  readonly titled: boolean;
  /** Whether it is the calendar, or the part around it. */
  readonly holder: boolean;
  /** Whether it stands beside the calendar and not in it. */
  readonly beside: boolean;
}

/** The parts of a calendar, and where the parts that stand in each of them end in the list. */
interface Tree {
  readonly pieces: readonly Piece[];
  readonly ends: readonly number[];
}

interface Arrow {
  readonly at: number;
  readonly way: Way;
  readonly month: boolean;
  readonly longer: boolean;
}

const wordsOn = ({ text, names }: Piece): string => `${text} ${names}`;

// How many letters the words on one part of a calendar may have, its name and what its page wrote on
// it, which is mostly styles. How many all its parts may have, each counted once for every part around
// it, and how many of them may say a way. A calendar past any of these is the person's, and none of
// its words is read.
const MOST_NAMED = 200;
const MOST_MARKED = 2000;
const MOST_LETTERS = 150_000;
const MOST_ARROWS = 16;

const isShort = ({ text, names, marks }: Piece): boolean =>
  text.trim().length <= MOST_NAMED &&
  names.trim().length <= MOST_NAMED &&
  marks.length <= MOST_MARKED;

/** The tree of `pieces`, unless that is too much to read. */
function treeOf(pieces: readonly Piece[]): Tree | undefined {
  if (!pieces.every(isShort)) return undefined;
  const ends = pieces.map((_, at) => at + 1);
  const sizes = pieces.map((piece) => wordsOn(piece).length + piece.marks.length);
  for (let at = pieces.length - 1; at > 0; at -= 1) {
    const around = pieces[at]?.around ?? 0;
    ends[around] = Math.max(ends[around] ?? 0, ends[at] ?? 0);
    sizes[around] = (sizes[around] ?? 0) + (sizes[at] ?? 0);
  }
  return sizes.reduce((all, one) => all + one, 0) > MOST_LETTERS ? undefined : { pieces, ends };
}

/** Whether the part at `at` stands in the one at `outer`, or is it. */
const isIn = ({ ends }: Tree, at: number, outer: number): boolean =>
  outer <= at && at < (ends[outer] ?? 0);

const inArrow = (tree: Tree, arrows: readonly Arrow[], at: number): boolean =>
  arrows.some((one) => isIn(tree, at, one.at));

/** The ways two readings name, and nothing when one of them was not read. */
function bothSay(one: Says | undefined, other: Says | undefined): Says | undefined {
  if (one === undefined || other === undefined) return undefined;
  const ways = [...new Set([...one.ways, ...other.ways])];
  return { ways, month: one.month || other.month, longer: one.longer || other.longer };
}

/** The part at `at` as an arrow, by what is written on it and in it. */
function arrowAt({ pieces, ends }: Tree, at: number): Arrow | undefined {
  const inside = pieces.slice(at, ends[at]);
  const [piece] = inside;
  if (piece === undefined || !piece.shows || piece.titled) return undefined;
  if (inside.some(({ stood, inDays }) => stood || inDays)) return undefined;
  const words = arrowWords(inside.map(wordsOn).join(" "));
  const marks = inside.map((one) => one.marks).join(" ");
  if (words === undefined || (words.ways.length === 0 && !/next|prev/i.test(marks)))
    return undefined;
  const says = bothSay(words, marksSay(marks));
  const [way, ...others] = says?.ways ?? [];
  if (says === undefined || way === undefined || others.length > 0) return undefined;
  return { at, way, month: says.month, longer: says.longer };
}

/** Whether `words` are an arrow's, a title's, or those of a button a calendar has beside them. */
const isKnown = (words: string): boolean =>
  arrowWords(words) !== undefined || saysTitle(words) || isAside(words);

// The names of a week's days, and the heading of a column for the numbers of the weeks.
const ROWS = new Set([7, 8]);

/**
 * Whether the parts at `places`, which stand with the title in one part, say nothing unknown but the
 * names of a week's days. Those are the only words of one row, each alone in it or in a part of its own.
 */
function saysOnlyDays({ pieces }: Tree, places: readonly number[]): boolean {
  const words = places.flatMap((place) => {
    const piece = pieces[place];
    if (piece === undefined || wordsOn(piece).trim() === "") return [];
    const row = pieces[piece.around]?.around ?? -1;
    return [{ rows: [piece.around, row], known: isKnown(wordsOn(piece)) }];
  });
  return words.every(
    ({ rows, known }) =>
      known || rows.some((row, at) => ROWS.has(words.filter((one) => one.rows[at] === row).length)),
  );
}

/** What `words` say beside an arrow, where a title says nothing against one. */
const besideArrow = (words: string): Says | undefined => arrowWords(saysTitle(words) ? "" : words);

/** Whether the part at `outer`, around the arrow `arrow`, says nothing but that it turns its way. */
function saysItToo(tree: Tree, arrows: readonly Arrow[], outer: number, arrow: Arrow): boolean {
  const { pieces, ends } = tree;
  const part = pieces[outer];
  if (part === undefined || part.stood) return false;
  const own = bothSay(besideArrow(part.text), marksSay(part.marks));
  // A calendar may have a name of its own, as "Choose date".
  if (part.holder) return own !== undefined && !part.presses && !doesMore(part.names);
  const others = arrows.filter(({ at }) => at !== outer);
  const title = pieces.findLastIndex(({ titled }) => titled);
  const inside = [...pieces.keys()]
    .slice(outer + 1, ends[outer])
    .filter((at) => !inArrow(tree, others, at) && !isIn(tree, at, arrow.at));
  // What stands in the title is the title's, whatever its parts are called.
  const rest = inside.filter((at) => pieces[at]?.titled !== true && !isIn(tree, at, title));
  if (part.titled && !saysOnlyDays(tree, rest)) return false;
  const texts = part.titled ? [] : inside.flatMap((at) => pieces[at] ?? []).map(wordsOn);
  const says = [besideArrow(part.names), arrowWords(texts.join(" "))].reduce(bothSay, own);
  if (says === undefined || says.ways.some((way) => way !== arrow.way)) return false;
  return !says.longer || says.ways.length === 0;
}

/** Whether each part around `arrow` says it too, as a press goes up through all of them. */
function passes(tree: Tree, arrows: readonly Arrow[], arrow: Arrow): boolean {
  let outer = tree.pieces[arrow.at]?.around ?? -1;
  while (outer >= 0) {
    if (!saysItToo(tree, arrows, outer, arrow)) return false;
    outer = tree.pieces[outer]?.around ?? -1;
  }
  return true;
}

/**
 * Whether every button of the calendar came with it and is an arrow, its title, or one for today, to
 * empty or to close it.
 */
const holdsNoOther = (tree: Tree, arrows: readonly Arrow[]): boolean =>
  tree.pieces.every((piece, at) => {
    if (piece.beside || piece.holder || !piece.presses || !piece.shows) return true;
    if (piece.stood || piece.inDays) return false;
    const label = tree.pieces.slice(at, tree.ends[at]).map(wordsOn).join(" ");
    return inArrow(tree, arrows, at) || saysTitle(label) || isAside(label);
  });

/** Whether nothing stands beside the calendar but arrows, its title once more and parts with no words. */
const standsAlone = (tree: Tree, arrows: readonly Arrow[]): boolean =>
  tree.pieces.every((piece, at) => {
    if (!piece.beside || !piece.shows || inArrow(tree, arrows, at)) return true;
    return !piece.presses && besideArrow(wordsOn(piece)) !== undefined;
  });

/**
 * The place in `pieces` of the one arrow that turns the calendar a month `way`, or nothing. Marks
 * that stand in each other are one arrow, the innermost, and a drawing beside hidden words is the
 * button around both. One beside the calendar has to say that it turns a month, as a form's "Next"
 * may stand there.
 */
export function arrowIn(pieces: readonly Piece[], way: Way): number | undefined {
  const tree = treeOf(pieces);
  if (tree === undefined) return undefined;
  const arrows = [...pieces.keys()].flatMap((at) => arrowAt(tree, at) ?? []);
  if (arrows.length > MOST_ARROWS || !holdsNoOther(tree, arrows)) return undefined;
  const ours = arrows.filter((one) => one.way === way && !one.longer && passes(tree, arrows, one));
  const inner = ours.filter(
    (one) => !ours.some((other) => other !== one && isIn(tree, other.at, one.at)),
  );
  const button = ours.findLast(
    ({ at }) => pieces[at]?.presses === true && inner.every((one) => isIn(tree, one.at, at)),
  );
  const found = inner.length === 1 ? inner[0] : button;
  if (found === undefined || pieces[found.at]?.beside !== true) return found?.at;
  const isMonths = ours.some(({ at, month }) => month && isIn(tree, found.at, at));
  return isMonths && standsAlone(tree, arrows) ? found.at : undefined;
}
