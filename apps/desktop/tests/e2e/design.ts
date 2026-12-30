// The design review: what a designer flags on a screen that works. design-facts.ts reads the page;
// these judges decide, so unit tests can feed them.
import type { Drawn } from "./design-facts.ts";
import { childrenOf, gapFaults, siblingFaults, stacked } from "./design-lists.ts";
import { contrast } from "./measure.ts";
import { clear, difference, opaque, over } from "./design-colour.ts";

const RADII = [0, 4, 6, 10, 14];
/** Two starts this close but apart were meant to be one line. A wider step is an indent. */
const NEAR = 12;
/** Two corners this close are one, as a computed style may count a part of a pixel off. */
const NO_STEP = 0.01;
/** Two colours this close (CIE76) look the same, so a fill this close to its ground shows nothing. */
const SAME = 1;

// Hover also changes ancestor fills. Blend each translucent layer over the one below it.
function groundOf(all: readonly Drawn[], index: number, pointer = false): string {
  const at = all[index];
  if (at === undefined) return "rgb(255, 255, 255)";
  // The page's own fill may be the root's, which the pointer's reading of the body does not give.
  const fill = pointer && (at.parent >= 0 || opaque(at.hoverFill)) ? at.hoverFill : at.fill;
  if (opaque(fill)) return over(fill, fill);
  const under = groundOf(all, at.parent, pointer);
  const mixed = over(fill, under);
  return opaque(mixed) ? mixed : under;
}

// An unreadable colour gives no evidence that the fill disappears into its background.
function fillShows(all: readonly Drawn[], fill: string, parent: number, pointer = false): boolean {
  if (clear(fill)) return false;
  const ground = groundOf(all, parent, pointer);
  const drawn = over(fill, ground);
  return !opaque(drawn) || difference(drawn, ground) >= SAME;
}

/** Whether `one` draws anything of its own: an edge, a fill unlike its ground, or a shadow. */
function draws(all: readonly Drawn[], one: Drawn): boolean {
  if (one.shadow || one.borders.some((width) => width > 0)) return true;
  // The page's own fill is the ground everything sits on, in light and in dark.
  return one.parent >= 0 && fillShows(all, one.fill, one.parent);
}

/** Whether all `one` draws is a line above or under it, with no fill or shadow. */
const onlyLines = (one: Drawn) =>
  !one.shadow && clear(one.fill) && one.borders[1] === 0 && one.borders[3] === 0;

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

const PLACED = { centre: "has its middle", end: "ends" } as const;

/** Rows that a column sets at its centre or end, a few pixels apart there. */
function placedFaults(reading: Reading, members: readonly number[]): string[] {
  const { all, rtl } = reading;
  return (["centre", "end"] as const).flatMap((sits) => {
    const placed = members.flatMap((index) => {
      const one = all[index];
      if (one?.sits !== sits) return [];
      const { x, width } = one.box;
      const inset = edged(reading, one) ? 0 : (one.padding[rtl ? 3 : 1] ?? 0);
      const at = sits === "centre" ? x + width / 2 : rtl ? x + inset : x + width - inset;
      return [{ index, starts: [at] }];
    });
    const pair = offLine(placed);
    return pair === undefined
      ? []
      : [
          `${all[pair[0].index]?.name} ${PLACED[sits]} at ${pair[2].toFixed(1)}, and ${all[pair[1].index]?.name} at ${pair[3].toFixed(1)}: off one line`,
        ];
  });
}

/** Siblings stacked in a column whose content starts a few pixels apart, off one line. */
export function lineFaults(all: readonly Drawn[]): string[] {
  const children = childrenOf(all);
  const faults: string[] = [];
  for (const [parent, members] of children) {
    if (members.length < 2 || !stacked(all, members)) continue;
    // A column starts on the side its own direction reads from, whatever its parts are written in.
    const rtl = all[parent]?.rtl === true;
    const starts = members.flatMap((index) => {
      const one = all[index];
      // Centred rows align by middle; unedged end rows align by end. An edged end block still shows its start.
      const edge = one !== undefined && edged({ all, children, rtl, litDraws: false }, one);
      if (one?.sits === "centre" || (one?.sits !== "" && !edge)) return [];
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
    faults.push(...placedFaults({ all, children, rtl, litDraws: false }, members));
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

/** The text a part shows on its row: its own, or every text its wrappers hold on one line. */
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
  // A letter set between two lines sits level with each, yet the two lines are no one row.
  const oneLine = held.every((a, at) => held.slice(at + 1).every((b) => level(a.band, b.band)));
  return oneLine ? held.map(({ one: inner }) => inner) : [];
}

/** Text of one size side by side on a row whose middles stand a few pixels apart. */
export function rowFaults(all: readonly Drawn[]): string[] {
  const children = childrenOf(all);
  const faults = [...children.values()].flatMap((members) => {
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
  // Two texts of one wrapper are read in its row and in its own.
  return [...new Set(faults)];
}

/** Whether every text `frame` holds is in a control, as in a box drawn round a field and its buttons. */
function onlyControlsIn(all: readonly Drawn[], frame: number): boolean {
  return all.every((one, index) => {
    const words = one.line !== null || one.band !== null;
    if (!words || index === frame) return !words;
    for (let up: Drawn | undefined = one; up !== undefined; up = all[up.parent]) {
      // A label is pressed as a control is, but its words name the field, as a panel's would.
      if (up.control !== "" && !up.kind.startsWith("label|")) return true;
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
    const hovered =
      one.hoverShadow || (one.parent >= 0 && fillShows(all, one.hoverFill, one.parent, true));
    if (boxed && one.control === "" && !draws(all, one) && !hovered)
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
      if (!RADII.some((step) => Math.abs(step - radius) <= NO_STEP) && !round)
        faults.add(`${one.name} has corners of ${radius} px, off the scale ${RADII.join(", ")}`);
    }
    for (const space of [...one.padding, one.gap, one.columnGap])
      if (Math.abs(space - Math.round(space / 2) * 2) > 0.01)
        faults.add(`${one.name} has a space of ${space} px, off the 2 px steps`);
  }
  return [...faults];
}

/** A handle that resizes shows the way it drags, as T3 Code's do. */
const DRAGS = /resize$/;

/** The arrow, or the sign that says no, on a control that is switched off. */
const STILL = /^(default|not-allowed)$/;

/**
 * A control a person presses that does not show the hand under the pointer, and one switched off
 * that shows anything but the arrow: the hand, or the text cursor over its words.
 */
export function cursorFaults(all: readonly Drawn[]): string[] {
  return all.flatMap((one) => {
    if (one.pressable && one.cursor !== "pointer" && !DRAGS.test(one.cursor))
      return [`${one.name} shows the ${one.cursor} cursor, where a control shows the hand`];
    if (one.off && !STILL.test(one.cursor))
      return [
        `${one.name} is switched off and shows the ${one.cursor} cursor, where it shows the arrow`,
      ];
    return [];
  });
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
    ...cursorFaults(all),
  ];
}
