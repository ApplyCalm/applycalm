// Proves which part of a calendar is the arrow that turns it a month on or back. A part is one only
// when all that is written on it, in it and around it up to the calendar is known and says so, and
// when the calendar holds nothing of a form. Where a part stands or points proves nothing, as that
// turns round from right to left. A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { saysTitle } from "./calendar-title.ts";
import { arrowWords, isAside, marksSay, type Says, type Way } from "./calendar-words.ts";

/**
 * A part of a calendar as its page wrote it (calendar-parts.ts). The calendar is the smallest part
 * that holds its title and all its days. Its days and the empty cells beside them are left out.
 */
export interface Piece {
  /** The place of the part around it in the list, or -1 when that is the calendar or the part around it. */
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
  /** Whether it is the calendar's title, or holds it. */
  readonly titled: boolean;
  /** Whether it stands beside the calendar and not in it. */
  readonly beside: boolean;
}

interface Arrow {
  readonly way: Way;
  readonly month: boolean;
  readonly longer: boolean;
}

/** The ways two readings name, and nothing when one of them was not read. */
function bothSay(one: Says | undefined, other: Says | undefined): Says | undefined {
  if (one === undefined || other === undefined) return undefined;
  const ways = [...new Set([...one.ways, ...other.ways])];
  return { ways, month: one.month || other.month, longer: one.longer || other.longer };
}

/** Whether the part at `at` stands in the one at `outer`, or is it. */
function isIn(pieces: readonly Piece[], at: number, outer: number): boolean {
  let here = at;
  while (here > outer) here = pieces[here]?.around ?? -1;
  return here === outer;
}

const wordsOn = ({ text, names }: Piece): string => `${text} ${names}`;

/** What is written on and in the part at `at`. */
function within(pieces: readonly Piece[], at: number): { label: string; marks: string } {
  const all = pieces.filter((_, place) => isIn(pieces, place, at));
  return { label: all.map(wordsOn).join(" "), marks: all.map(({ marks }) => marks).join(" ") };
}

/** The part at `at` as an arrow, by what is written on it and in it. */
function arrowAt(pieces: readonly Piece[], at: number): Arrow | undefined {
  const piece = pieces[at];
  if (piece === undefined || !piece.shows || piece.titled) return undefined;
  const { label, marks } = within(pieces, at);
  const words = arrowWords(label);
  if (words === undefined || (words.ways.length === 0 && !/next|prev/i.test(marks)))
    return undefined;
  const says = bothSay(words, marksSay(marks));
  const [way, ...others] = says?.ways ?? [];
  if (says === undefined || way === undefined || others.length > 0) return undefined;
  return { way, month: says.month, longer: says.longer };
}

/** Whether `words` are an arrow's, a title's, or those of a button a calendar has beside them. */
const isKnown = (words: string, marks: string): boolean =>
  arrowWords(words) !== undefined || saysTitle(words) || isAside(words, marks);

// The names of a week's days, and the heading of a column for the numbers of the weeks.
const ROWS = new Set([7, 8]);

/**
 * Whether the parts at `places`, which stand with the title in one part, say nothing unknown but the
 * names of a week's days. Those are the only words of one row, each alone in it or in a part of its own.
 */
function saysOnlyDays(pieces: readonly Piece[], places: readonly number[]): boolean {
  const words = places.flatMap((place) => {
    const piece = pieces[place];
    if (piece === undefined || wordsOn(piece).trim() === "") return [];
    const row = pieces[piece.around]?.around ?? -1;
    return [{ rows: [piece.around, row], known: isKnown(wordsOn(piece), piece.marks) }];
  });
  return words.every(
    ({ rows, known }) =>
      known || rows.some((row, at) => ROWS.has(words.filter((one) => one.rows[at] === row).length)),
  );
}

/**
 * Whether the parts around the one at `at` say nothing but that it turns the calendar `way`, as a
 * press goes up through each of them. Their words are read without those of other arrows, and one
 * that holds the title may also say that and the days of a week.
 */
function passes(
  pieces: readonly Piece[],
  arrows: ReadonlyMap<number, Arrow>,
  at: number,
  way: Way,
): boolean {
  const title = pieces.findLastIndex(({ titled }) => titled);
  for (let outer = pieces[at]?.around ?? -1; outer >= 0; outer = pieces[outer]?.around ?? -1) {
    const part = pieces[outer];
    if (part === undefined) return false;
    const inArrow = (place: number) =>
      [...arrows.keys()].some((one) => one !== outer && isIn(pieces, place, one));
    const inside = [...pieces.keys()].filter(
      (place) =>
        place !== outer &&
        isIn(pieces, place, outer) &&
        !inArrow(place) &&
        !isIn(pieces, place, at),
    );
    // What stands in the title is the title's, whatever its parts are called.
    const others = inside.filter((place) => !pieces[place]?.titled && !isIn(pieces, place, title));
    if (part.titled && !saysOnlyDays(pieces, others)) return false;
    const texts = part.titled ? [] : inside.flatMap((place) => pieces[place] ?? []).map(wordsOn);
    const own = part.titled && saysTitle(part.text) ? "" : part.text;
    const says = bothSay(arrowWords([own, part.names, ...texts].join(" ")), marksSay(part.marks));
    if (says === undefined || says.ways.some((one) => one !== way)) return false;
    if (says.longer && says.ways.length > 0) return false;
  }
  return true;
}

/** Whether every button of the calendar is an arrow, its title, or one for today, to empty or to close. */
const holdsNoOther = (pieces: readonly Piece[], arrows: ReadonlyMap<number, Arrow>): boolean =>
  pieces.every((piece, at) => {
    if (piece.beside || !piece.presses || !piece.shows) return true;
    if ([...arrows.keys()].some((one) => isIn(pieces, at, one))) return true;
    const { label, marks } = within(pieces, at);
    return saysTitle(label) || isAside(label, marks);
  });

/** Whether nothing stands beside the calendar but arrows, its title once more and parts with no words. */
const standsAlone = (pieces: readonly Piece[], arrows: ReadonlyMap<number, Arrow>): boolean =>
  pieces.every((piece, at) => {
    if (!piece.beside || !piece.shows) return true;
    if ([...arrows.keys()].some((one) => isIn(pieces, at, one))) return true;
    const words = wordsOn(piece);
    return !piece.presses && (saysTitle(words) || arrowWords(words) !== undefined);
  });

/**
 * The place in `pieces` of the one arrow that turns the calendar a month `way`, or nothing. Marks
 * that stand in each other are one arrow, the innermost, and a drawing beside hidden words is the
 * button around both. One beside the calendar has to say that it turns a month, as a form's "Next"
 * may stand there.
 */
export function arrowIn(pieces: readonly Piece[], way: Way): number | undefined {
  const arrows = new Map<number, Arrow>();
  for (const at of pieces.keys()) {
    const arrow = arrowAt(pieces, at);
    if (arrow !== undefined) arrows.set(at, arrow);
  }
  if (!holdsNoOther(pieces, arrows)) return undefined;
  const ours = [...arrows].flatMap(([at, one]) =>
    one.way === way && !one.longer && passes(pieces, arrows, at, way) ? [at] : [],
  );
  const inner = ours.filter((at) => !ours.some((one) => one !== at && isIn(pieces, one, at)));
  const [first] = inner;
  if (first === undefined) return undefined;
  const around = ours.findLast(
    (at) => pieces[at]?.presses === true && inner.every((one) => isIn(pieces, one, at)),
  );
  const found = inner.length === 1 ? first : around;
  if (found === undefined) return undefined;
  if (pieces[found]?.beside !== true) return found;
  const outermost = ours.find((at) => isIn(pieces, found, at)) ?? found;
  return arrows.get(outermost)?.month === true && standsAlone(pieces, arrows) ? found : undefined;
}
