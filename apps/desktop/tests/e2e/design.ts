// The design review: what a designer flags on a screen that works. design-facts.ts reads the page;
// these judges decide, so unit tests can feed them.
import type { Drawn } from "./design-facts.ts";
import { contrast } from "./measure.ts";
import { clear, difference, opaque } from "./design-colour.ts";

const RADII = [0, 4, 6, 10, 14];
/** Two starts this close but apart were meant to be one line. A wider step is an indent. */
const NEAR = 12;
/** Two colours this close (CIE76) look the same, so a fill this close to its ground shows nothing. */
const SAME = 1;

/** The first fill under `index` that is not see-through, its own included. */
function groundOf(all: readonly Drawn[], index: number): string {
  for (let at = all[index]; at !== undefined; at = all[at.parent])
    if (opaque(at.fill)) return at.fill;
  return "rgb(255, 255, 255)";
}

/** Whether `one` draws anything of its own: an edge, a fill unlike its ground, or a shadow. */
function draws(all: readonly Drawn[], one: Drawn): boolean {
  if (one.shadow || one.borders.some((width) => width > 0)) return true;
  // The page's own fill is the ground everything sits on, in light and in dark.
  if (clear(one.fill) || one.parent < 0) return false;
  return !opaque(one.fill) || difference(one.fill, groundOf(all, one.parent)) >= SAME;
}

/** Whether all `one` draws is a line above or under it, with no fill or shadow. */
const onlyLines = (one: Drawn) =>
  !one.shadow && clear(one.fill) && one.borders[1] === 0 && one.borders[3] === 0;

function childrenOf(all: readonly Drawn[]): Map<number, number[]> {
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

interface Run {
  readonly members: number[];
  readonly head: string;
  /** The parts of the row that starts the run. */
  readonly tags: readonly string[];
}

/** How many parts one row holds that the other lacks, counted both ways. */
function partsApart(a: readonly string[], b: readonly string[]): number {
  const left = [...b];
  let apart = 0;
  for (const tag of a) {
    const at = left.indexOf(tag);
    if (at < 0) apart += 1;
    else left.splice(at, 1);
  }
  return apart + left.length;
}

/**
 * Each run of neighbouring siblings of one kind, as the rows of one list: items of a list, or
 * blocks that hold the parts of the block that starts the run, give or take one.
 */
function runsOf(all: readonly Drawn[], members: readonly number[]): number[][] {
  const runs: Run[] = [];
  for (const index of members) {
    const { head, tags } = partsOf(all[index]?.kind ?? "");
    const last = runs.at(-1);
    if (last?.head === head && (ITEM.test(head) || partsApart(last.tags, tags) <= 1))
      last.members.push(index);
    else runs.push({ members: [index], head, tags });
  }
  return runs.map((run) => run.members);
}

/** Siblings stacked one under the other, each below the one before. */
function stacked(all: readonly Drawn[], members: readonly number[]): boolean {
  return members.every((index, at) => {
    const before = all[members[at - 1] ?? -1];
    const one = all[index];
    return (
      before === undefined || one === undefined || one.box.y >= before.box.y + before.box.height - 1
    );
  });
}

const startOf = (box: Drawn["box"], rtl: boolean) => (rtl ? box.x + box.width : box.x);

/**
 * How a column's starts are read: the page, what each element holds, the column's direction, and
 * whether a fill that may be a highlight counts as an edge.
 */
interface Reading {
  readonly all: readonly Drawn[];
  readonly children: Map<number, number[]>;
  readonly rtl: boolean;
  readonly litDraws: boolean;
}

/** Whether `one` shows its own start: an icon, a border on that side, or a fill or shadow. */
function edged({ all, rtl, litDraws }: Reading, one: Drawn): boolean {
  // A highlight, and a line drawn under a row, run into the margin past where the row's content starts.
  return (
    one.icon ||
    (one.borders[rtl ? 1 : 3] ?? 0) > 0 ||
    ((litDraws || !one.lit) && draws(all, one) && !onlyLines(one))
  );
}

/**
 * Where what `index` shows begins, in the reading's direction: the first edge, fill, icon or line
 * of text among it and what it holds, or null when it shows none of them that way.
 */
function inkStart(reading: Reading, index: number): number | null {
  const { all, children, rtl } = reading;
  const one = all[index];
  if (one === undefined) return null;
  // What an edge, a fill or an icon holds starts after it, so the search stops there.
  if (edged(reading, one)) return startOf(one.box, rtl);
  // What a block pushes to the column's end starts wherever its width puts it.
  if (one.pushes === (rtl ? "left" : "right")) return null;
  const text = one.line === null ? null : one.line[rtl ? 1 : 0];
  const starts = [text, ...(children.get(index) ?? []).map((child) => inkStart(reading, child))];
  const found = starts.filter((start): start is number => start !== null);
  if (found.length === 0) return null;
  return rtl ? Math.max(...found) : Math.min(...found);
}

interface Starts {
  readonly index: number;
  /** Where it starts with a lit fill read as a highlight, and as an edge, when they differ. */
  readonly starts: readonly number[];
}

/** Two members of a column that start a few pixels apart, whichever way a lit fill is read. */
function offLine(starts: readonly Starts[]): [Starts, Starts, number, number] | undefined {
  for (const [at, a] of starts.entries())
    for (const b of starts.slice(at + 1)) {
      const pairs = a.starts.flatMap((x) => b.starts.map((y) => [x, y, Math.abs(x - y)] as const));
      const near = pairs.find(([, , apart]) => apart > 0.5 && apart < NEAR);
      if (near !== undefined && pairs.every(([, , apart]) => apart > 0.5))
        return [a, b, near[0], near[1]];
    }
  return undefined;
}

/** Siblings stacked in a column whose content starts a few pixels apart, off one line. */
export function lineFaults(all: readonly Drawn[]): string[] {
  const children = childrenOf(all);
  const faults: string[] = [];
  for (const [parent, members] of children) {
    if (members.length < 2 || !stacked(all, members)) continue;
    // A column starts on the side its own direction reads from, whatever its parts are written in.
    const rtl = all[parent]?.rtl === true;
    // A row the column sets at its centre or its end starts wherever its width puts it.
    const starts = members.flatMap((index) => {
      if (all[index]?.sits !== "") return [];
      const both = [false, true]
        .map((litDraws) => inkStart({ all, children, rtl, litDraws }, index))
        .filter((start): start is number => start !== null);
      return both.length === 0 ? [] : [{ index, starts: [...new Set(both)] }];
    });
    const pair = offLine(starts);
    if (pair !== undefined)
      faults.push(
        `${all[pair[0].index]?.name} starts at ${pair[2].toFixed(1)}, and ${all[pair[1].index]?.name} at ${pair[3].toFixed(1)}: off one line`,
      );
  }
  return faults;
}

const level = (a: readonly [number, number], b: readonly [number, number]) =>
  a[0] < b[1] && b[0] < a[1];

const middle = (band: readonly [number, number]) => (band[0] + band[1]) / 2;

/** How far apart the middles of two texts of one size stand, side by side on one row; else 0. */
function rowStep(a: Drawn, b: Drawn): number {
  if (a.band === null || b.band === null) return 0;
  const apart = a.box.x + a.box.width <= b.box.x + 1 || b.box.x + b.box.width <= a.box.x + 1;
  const size = Math.abs(a.band[1] - a.band[0] - (b.band[1] - b.band[0]));
  return apart && level(a.band, b.band) && size <= 0.5
    ? Math.abs(middle(a.band) - middle(b.band))
    : 0;
}

/** The text a part shows on its row: its own, or the one line of text its wrappers hold. */
function rowText(all: readonly Drawn[], children: Map<number, number[]>, index: number): Drawn[] {
  const one = all[index];
  if (one === undefined || one.band !== null) return one === undefined ? [] : [one];
  const held: { one: Drawn; band: readonly [number, number] }[] = [];
  const walk = (at: number): void => {
    for (const child of children.get(at) ?? []) {
      const inner = all[child];
      if (inner?.band === null || inner === undefined) walk(child);
      else held.push({ one: inner, band: inner.band });
    }
  };
  walk(index);
  const first = held[0];
  return first !== undefined && held.every(({ band }) => level(band, first.band))
    ? [first.one]
    : [];
}

/** Text of one size side by side on a row whose middles stand a few pixels apart. */
export function rowFaults(all: readonly Drawn[]): string[] {
  const children = childrenOf(all);
  return [...children.values()].flatMap((members) => {
    const texts = members.flatMap((index) => rowText(all, children, index));
    const pair = texts
      .flatMap((a, at) => texts.slice(at + 1).map((b) => [a, b] as const))
      .find(([a, b]) => rowStep(a, b) > 0.5 && rowStep(a, b) < NEAR);
    return pair === undefined
      ? []
      : [
          `${pair[0].name} and ${pair[1].name} stand ${rowStep(...pair).toFixed(1)} px apart on one row`,
        ];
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

/** The rows of `group` without the border on `side` that other rows of it have. */
function missingBorders(all: readonly Drawn[], group: readonly number[], side: number): string[] {
  const framed = group.filter((index) => all[index]?.borders.every((width) => width > 0));
  // One row framed on every side, as a chip beside plain text, frames itself and no list.
  const bordered = group.filter(
    (index) =>
      (all[index]?.borders[side] ?? 0) > 0 && (framed.length > 1 || !framed.includes(index)),
  );
  const next = new Map(group.map((index) => [index, neighbour(all, group, index, side)]));
  const lined = [...next.values()].some((one) => one !== undefined);
  // A border on a side that faces no other row, as a stripe at the start of a stacked row, marks
  // that row. Only framed rows keep such a border, each of them.
  if (!lined && framed.length < 2) return [];
  const last = (index: number | undefined) =>
    index !== undefined && lined && next.get(index) === undefined;
  // A line between the last two rows, drawn by either, is the one line that may set a row apart.
  const lastLine = (index: number) =>
    lined &&
    (side === 0 || side === 3 ? ![...next.values()].includes(index) : last(next.get(index)));
  // A frame closes on its last row too, with borders on the sides beside that line.
  const closes = (index: number) =>
    [1, 3].every((turn) => (all[index]?.borders[(side + turn) % 4] ?? 0) > 0);
  // The last row on that side, and the chosen row with the line it touches, may drop it.
  const bound = group.filter(
    (index) =>
      !(last(index) && !closes(index)) &&
      all[index]?.current !== true &&
      all[next.get(index) ?? -1]?.current !== true,
  );
  const lines = bound.filter((index) => bordered.includes(index));
  if (lines.every(lastLine)) return [];
  return bound.flatMap((index) => {
    const one = all[index];
    if (one === undefined || one.borders[side] !== 0) return [];
    const name = ["top", "right", "bottom", "left"][side];
    return [
      `${one.name} has no ${name} border, where ${bordered.length} of its ${group.length} siblings have one`,
    ];
  });
}

/** A border its kind's other members have, missing from one, as a designer sees a gap in a list. */
export function siblingFaults(all: readonly Drawn[]): string[] {
  return [...childrenOf(all).values()]
    .flatMap((members) => runsOf(all, members))
    .filter((group) => group.length >= 3)
    .flatMap((group) => [0, 1, 2, 3].flatMap((side) => missingBorders(all, group, side)));
}

/** One list whose rows stand at different distances from each other. */
export function gapFaults(all: readonly Drawn[]): string[] {
  const faults: string[] = [];
  for (const members of childrenOf(all).values()) {
    for (const group of runsOf(all, members)) {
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

/** Whether every text `frame` holds is in a control, as in a box drawn round a field and its buttons. */
function onlyControlsIn(all: readonly Drawn[], frame: number): boolean {
  return all.every((one, index) => {
    const words = one.line !== null || one.band !== null;
    if (!words || index === frame) return !words;
    for (let up: Drawn | undefined = one; up !== undefined; up = all[up.parent]) {
      if (up.control !== "") return true;
      if (up.parent === frame) return false;
    }
    return true;
  });
}

/** How well the edge of a field shows: its own, or that of a frame drawn close around it. */
function frameContrast(all: readonly Drawn[], index: number): number {
  const field = all[index]?.box;
  if (field === undefined) return 1;
  let best = 1;
  for (let step = index, depth = 0; depth < 4; step = all[step]?.parent ?? -1, depth += 1) {
    const at = all[step];
    // A panel far around the field draws no edge of the field's own. A button beside the field
    // widens its box, and only more above or below the field, or its label, makes it a panel.
    if (
      at === undefined ||
      at.parent < 0 ||
      field.width < at.box.width / 2 ||
      field.height < at.box.height / 2
    )
      break;
    if (depth > 0 && !onlyControlsIn(all, step)) break;
    const ground = groundOf(all, at.parent);
    // The field's own edge may be a line under it, but a block around it frames it on every side.
    const sides = at.borders.flatMap((width, side) =>
      width > 0 ? [contrast(at.borderColours[side] ?? "", ground) ?? 1] : [],
    );
    if (sides.length === 4 || (depth === 0 && sides.length > 0))
      best = Math.max(best, Math.min(...sides));
    if (opaque(at.fill)) best = Math.max(best, contrast(at.fill, ground) ?? 1);
    if (best >= 3) return best;
  }
  return best;
}

/** A box drawn with corners and nothing that shows them, and a field whose edge is too faint. */
export function edgeFaults(all: readonly Drawn[]): string[] {
  const faults: string[] = [];
  all.forEach((one, index) => {
    if (one.control === "field") {
      const shown = frameContrast(all, index);
      if (shown < 3)
        faults.push(`${one.name}'s edge shows at ${shown.toFixed(2)} to 1, under 3 to 1`);
    }
    const boxed = one.radius >= 4 && one.box.width >= 24 && one.box.height >= 24;
    // A tab that fills under the pointer shows its corners then.
    if (boxed && one.control === "" && !draws(all, one) && !one.drawsOnHover)
      faults.push(`${one.name} has corners of ${one.radius} px that no edge, fill or shadow shows`);
  });
  return faults;
}

const isCard = (one: Drawn) =>
  one.control === "" &&
  !one.floats &&
  one.radius >= 8 &&
  one.box.width >= 120 &&
  one.box.height >= 48 &&
  (one.borders.every((width) => width > 0) || one.shadow);

/** A card drawn inside another card. */
export function nestingFaults(all: readonly Drawn[]): string[] {
  return all.flatMap((one) => {
    if (!isCard(one)) return [];
    for (let at = all[one.parent]; at !== undefined; at = all[at.parent])
      if (isCard(at)) return [`${one.name} is a card inside the card ${at.name}`];
    return [];
  });
}

/** A part that runs past the edge of the panel it sits on. */
export function spillFaults(all: readonly Drawn[]): string[] {
  return all.flatMap((one) => {
    if (one.floats) return [];
    for (let at = all[one.parent]; at !== undefined; at = all[at.parent]) {
      if (!at.clips && !draws(all, at)) continue;
      if (at.clips) return [];
      const past = Math.max(
        at.box.x - one.box.x,
        one.box.x + one.box.width - (at.box.x + at.box.width),
        at.box.y - one.box.y,
        one.box.y + one.box.height - (at.box.y + at.box.height),
      );
      return past > 1
        ? [`${one.name} runs ${Math.round(past)} px past the edge of ${at.name}`]
        : [];
    }
    return [];
  });
}

/** A corner or a space that is not on the tokens' scale. */
export function scaleFaults(all: readonly Drawn[]): string[] {
  const faults = new Set<string>();
  for (const one of all) {
    for (const radius of new Set([one.radius, ...one.corners])) {
      const round = radius * 2 >= Math.min(one.box.width, one.box.height) - 1;
      if (!RADII.includes(Math.round(radius)) && !round)
        faults.add(`${one.name} has corners of ${radius} px, off the scale ${RADII.join(", ")}`);
    }
    for (const space of [...one.padding, one.gap, one.columnGap])
      if (Math.abs(space - Math.round(space / 2) * 2) > 0.01)
        faults.add(`${one.name} has a space of ${space} px, off the 2 px steps`);
  }
  return [...faults];
}

/** Every flaw a designer would flag on the page `all` was read from. */
export function designFaults(all: readonly Drawn[]): string[] {
  return [
    ...siblingFaults(all),
    ...lineFaults(all),
    ...rowFaults(all),
    ...gapFaults(all),
    ...edgeFaults(all),
    ...nestingFaults(all),
    ...spillFaults(all),
    ...scaleFaults(all),
  ];
}
