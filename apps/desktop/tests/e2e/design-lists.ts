// The design review's judges of lists: which siblings are rows of one list, and the borders and
// the gaps those rows must share. design.ts holds the other judges.
import type { Drawn } from "./design-facts.ts";

const SIDES = ["top", "right", "bottom", "left"];

/** What each element holds, by its index, without the parts placed out of the flow. */
export function childrenOf(all: readonly Drawn[]): Map<number, number[]> {
  const children = new Map<number, number[]>();
  all.forEach((one, index) => {
    if (one.floats) return;
    children.set(one.parent, [...(children.get(one.parent) ?? []), index]);
  });
  return children;
}

/** A kind's tag, role and part, and the tags of the children of its kind. */
function partsOf(kind: string): { readonly head: string; readonly tags: readonly string[] } {
  const cut = kind.lastIndexOf("|");
  const tags = kind.slice(cut + 1);
  return { head: kind.slice(0, cut), tags: tags === "" ? [] : tags.split(",") };
}

/** A list's item, by its tag and role: whatever each holds, its siblings are rows of one list. */
const ITEM = /^(li|tr)\||^[a-z0-9]+\|(listitem|option|row|tab|treeitem|menuitem\w*)\|/;
const HEADING = /^h[1-6]$/i;
/** What sets a word apart inside a line of text, as a name in its own direction, and is no part. */
const MARK = /^(BDI|BR|B|STRONG|EM|I|KBD|CODE|SMALL|TIME|ABBR|MARK)$/;

interface Run {
  readonly members: number[];
  readonly head: string;
  /** Whether its rows are or hold a heading, which starts a list of its own. */
  readonly headed: boolean;
  /** The parts every row of it holds, and whether its rows hold none: text alone. */
  shared: ReadonlySet<string>;
  bare: boolean;
}

/**
 * Each run of neighbouring siblings of one kind, as the rows of one list: items of a list, or
 * blocks that all share a part, or that all hold none. A heading and the rows under it are two.
 */
export function runsOf(all: readonly Drawn[], members: readonly number[]): number[][] {
  const runs: Run[] = [];
  for (const index of members) {
    const { head, tags } = partsOf(all[index]?.kind ?? "");
    // A word set apart in a row's text is no part, so rows that share one alone are no list.
    const parts = tags.filter((tag) => !MARK.test(tag));
    const headed = HEADING.test(head.split("|")[0] ?? "") || head.split("|")[1] === "heading";
    const run = runs.at(-1);
    const same =
      run?.head === head && run.headed === (headed || tags.some((tag) => HEADING.test(tag)));
    const shares =
      run !== undefined &&
      ((run.bare && parts.length === 0) || parts.some((tag) => run.shared.has(tag)));
    if (run !== undefined && same && (ITEM.test(head) || shares)) {
      run.members.push(index);
      run.shared = new Set(parts.filter((tag) => run.shared.has(tag)));
      run.bare &&= parts.length === 0;
    } else
      runs.push({
        members: [index],
        head,
        headed: headed || tags.some((tag) => HEADING.test(tag)),
        shared: new Set(parts),
        bare: parts.length === 0,
      });
  }
  return runs.map((run) => run.members);
}

/** Siblings stacked one under the other, each below the one before. A header that sticks is left out. */
export function stacked(all: readonly Drawn[], members: readonly number[]): boolean {
  const flowing = members.filter((index) => all[index]?.sticks !== true);
  return flowing.every((index, at) => {
    const before = all[flowing[at - 1] ?? -1];
    const one = all[index];
    return (
      before === undefined || one === undefined || one.box.y >= before.box.y + before.box.height - 1
    );
  });
}

/** How far `box` stands past `from`'s side `side` (top, right, bottom, left), or -1 off it. */
function beyond(from: Drawn["box"], box: Drawn["box"], side: number): number {
  const across =
    side % 2 === 0
      ? box.x < from.x + from.width && from.x < box.x + box.width
      : box.y < from.y + from.height && from.y < box.y + box.height;
  const gaps = [
    from.y - (box.y + box.height),
    box.x - (from.x + from.width),
    box.y - (from.y + from.height),
    from.x - (box.x + box.width),
  ];
  // Rows that share a line overlap it by its width.
  return across && (gaps[side] ?? -2) >= -1 ? Math.max(0, gaps[side] ?? 0) : -1;
}

/** The row of `group` next to `index` on `side`, the nearest one past that side. */
function neighbour(all: readonly Drawn[], group: readonly number[], index: number, side: number) {
  const from = all[index]?.box;
  const near = group
    .flatMap((other) => {
      const box = all[other]?.box;
      const gap =
        other === index || box === undefined || from === undefined ? -1 : beyond(from, box, side);
      return gap < 0 ? [] : [{ other, gap }];
    })
    .toSorted((a, b) => a.gap - b.gap);
  return near[0]?.other;
}

/** The rows of one list, and the one row framed on every side among rows with no border: a chip. */
interface Rows {
  readonly all: readonly Drawn[];
  readonly group: readonly number[];
  readonly framed: readonly number[];
  readonly chip: number | undefined;
}

function rowsOf(all: readonly Drawn[], group: readonly number[]): Rows {
  const framed = group.filter((index) => all[index]?.borders.every((width) => width > 0));
  const plain = group.every(
    (index) => framed.includes(index) || all[index]?.borders.every((width) => width === 0),
  );
  return { all, group, framed, chip: framed.length === 1 && plain ? framed[0] : undefined };
}

/** Whether `index` draws a line on `side`. A chip frames itself and draws no line of the list. */
const drawsLine = (rows: Rows, index: number, side: number) =>
  index !== rows.chip && (rows.all[index]?.borders[side] ?? 0) > 0;

const chosen = (rows: Rows, index: number) => rows.all[index]?.current === true;

/** Whether a row that is not chosen draws between rows the line `index` draws on `side`. */
function drawnByOthers(rows: Rows, index: number, side: number): boolean {
  const { all, group } = rows;
  const width = all[index]?.borders[side];
  const colour = all[index]?.borderColours[side];
  return group.some(
    (other) =>
      !chosen(rows, other) &&
      [side, (side + 2) % 4].some(
        (on) =>
          drawsLine(rows, other, on) &&
          neighbour(all, group, other, on) !== undefined &&
          all[other]?.borders[on] === width &&
          all[other]?.borderColours[on] === colour,
      ),
  );
}

function lost(rows: Rows, index: number, side: number): string {
  const count = rows.group.filter((other) => drawsLine(rows, other, side)).length;
  return `${rows.all[index]?.name} has no ${SIDES[side]} border, where ${count} of its ${rows.group.length} siblings have one`;
}

/** When rows are framed on every side, a row that is not chosen keeps every side of its frame. */
function frameFaults(rows: Rows): string[] {
  if (rows.framed.length < 2) return [];
  return rows.group.flatMap((index) =>
    chosen(rows, index)
      ? []
      : [0, 1, 2, 3]
          .filter((side) => !drawsLine(rows, index, side))
          .map((side) => lost(rows, index, side)),
  );
}

/**
 * Between rows side by side on `side` (right or bottom): when a row that is not chosen draws a line
 * between two of them, every two have one, drawn by either. One line before the last row alone
 * sets that row apart, and the chosen row with the lines it touches may differ. The chosen row's
 * line counts as one of them when a row that is not chosen draws the same.
 */
function dividerFaults(rows: Rows, side: number): string[] {
  const facing = (side + 2) % 4;
  const gaps = rows.group.flatMap((index) => {
    const next = neighbour(rows.all, rows.group, index, side);
    return next === undefined ? [] : [{ index, next }];
  });
  const lineBy = (index: number, on: number) =>
    drawsLine(rows, index, on) && (!chosen(rows, index) || drawnByOthers(rows, index, on));
  const shown = gaps.filter(({ index, next }) => lineBy(index, side) || lineBy(next, facing));
  const ends = rows.group.slice(-2);
  const beforeLast = ({ index, next }: (typeof gaps)[number]) =>
    ends.includes(index) && ends.includes(next);
  if (shown.length === 0 || (shown.length === 1 && shown.every(beforeLast))) return [];
  const drawnBefore = rows.group.filter((index) => drawsLine(rows, index, side)).length;
  const drawnAfter = rows.group.filter((index) => drawsLine(rows, index, facing)).length;
  return gaps
    .filter(
      ({ index, next }) =>
        !drawsLine(rows, index, side) &&
        !drawsLine(rows, next, facing) &&
        !chosen(rows, index) &&
        !chosen(rows, next),
    )
    .map(({ index, next }) =>
      drawnBefore >= drawnAfter ? lost(rows, index, side) : lost(rows, next, facing),
    );
}

const shapeOf = (kind: string): string => {
  const { head, tags } = partsOf(kind);
  return `${head}|${tags.filter((tag) => !MARK.test(tag)).join(",")}`;
};

/**
 * On a side that faces no other row, as the start of a stacked row, rows alike keep a border one
 * of them draws. A row unlike the others, as a changed line of a CV, may be marked by one.
 */
function ownEdgeFaults(rows: Rows, side: number): string[] {
  const { all, group } = rows;
  if (group.some((index) => neighbour(all, group, index, side) !== undefined)) return [];
  return group.flatMap((index) => {
    if (chosen(rows, index) || drawsLine(rows, index, side)) return [];
    const alike = group.some(
      (other) =>
        shapeOf(all[other]?.kind ?? "") === shapeOf(all[index]?.kind ?? "") &&
        !chosen(rows, other) &&
        drawsLine(rows, other, side),
    );
    return alike ? [lost(rows, index, side)] : [];
  });
}

/** A border its kind's other members have, missing from one, as a designer sees a gap in a list. */
export function siblingFaults(all: readonly Drawn[]): string[] {
  return [...childrenOf(all).values()]
    .flatMap((members) => runsOf(all, members))
    .filter((group) => group.length >= 3)
    .flatMap((group) => {
      const rows = rowsOf(all, group);
      const faults = [
        ...frameFaults(rows),
        ...[1, 2].flatMap((side) => dividerFaults(rows, side)),
        ...[0, 1, 2, 3].flatMap((side) => ownEdgeFaults(rows, side)),
      ];
      return [...new Set(faults)];
    });
}

/** One list whose rows stand at different distances from each other. */
export function gapFaults(all: readonly Drawn[]): string[] {
  const faults: string[] = [];
  for (const members of childrenOf(all).values()) {
    for (const run of runsOf(all, members)) {
      const group = run.filter((index) => all[index]?.sticks !== true);
      if (group.length < 3 || !stacked(all, group)) continue;
      const gaps = group.slice(1).map((index, at) => {
        const one = all[index];
        const before = all[group[at] ?? -1];
        return one === undefined || before === undefined
          ? 0
          : one.box.y - (before.box.y + before.box.height);
      });
      if (Math.max(...gaps) - Math.min(...gaps) > 1)
        faults.push(
          `The rows of ${all[group[0] ?? 0]?.name} stand ${gaps.map((gap) => Math.round(gap)).join(", ")} px apart`,
        );
    }
  }
  return faults;
}
