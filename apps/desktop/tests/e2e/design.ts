// The design review: what a designer flags on a screen that works. design-facts.ts reads the page;
// these judges decide, so unit tests can feed them.
import type { Drawn } from "./design-facts.ts";
import { contrast } from "./measure.ts";

const RADII = [0, 4, 6, 10, 14];
/** Two starts this close but apart were meant to be one line. A wider step is an indent. */
const NEAR = 12;
/** Two colours this close (CIE76) look the same, so a fill this close to its ground shows nothing. */
const SAME = 1;

function channels(colour: string): number[] | undefined {
  const match = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(colour);
  return match === null ? undefined : match.slice(1).map((part) => Number(part ?? 1));
}

const opaque = (colour: string) => channels(colour)?.[3] === 1;
const clear = (colour: string) => channels(colour)?.[3] === 0;

function lab(colour: string): number[] {
  const [r = 0, g = 0, b = 0] = (channels(colour) ?? []).slice(0, 3).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116));
  const [x = 0, y = 0, z = 0] = xyz;
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How far apart two opaque colours look, as CIE76's distance in Lab. */
export function difference(first: string, second: string): number {
  const a = lab(first);
  const b = lab(second);
  return Math.hypot(...a.map((value, at) => value - (b[at] ?? 0)));
}

/** The first fill under `index` that is not see-through, its own included. */
function groundOf(all: readonly Drawn[], index: number): string {
  for (let at = all[index]; at !== undefined; at = all[at.parent])
    if (opaque(at.fill)) return at.fill;
  return "rgb(255, 255, 255)";
}

/** Whether `one` draws anything of its own: an edge, a fill unlike its ground, or a shadow. */
function draws(all: readonly Drawn[], one: Drawn): boolean {
  if (one.shadow || one.borders.some((width) => width > 0)) return true;
  if (clear(one.fill)) return false;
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

/** Each run of neighbouring siblings of one kind, as the rows of one list. */
function runsOf(all: readonly Drawn[], members: readonly number[]): number[][] {
  const runs: number[][] = [];
  for (const index of members) {
    const last = runs.at(-1);
    if (last !== undefined && all[last.at(-1) ?? -1]?.kind === all[index]?.kind) last.push(index);
    else runs.push([index]);
  }
  return runs;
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
const spread = (values: readonly number[]) => Math.max(...values) - Math.min(...values);

/** Whether `one` shows its own start: an icon, a border on that side, or a fill or shadow at rest. */
function edged(all: readonly Drawn[], one: Drawn, rtl: boolean): boolean {
  // A highlight, and a line drawn under a row, run into the margin past where the row's content starts.
  return (
    one.icon ||
    (one.borders[rtl ? 1 : 3] ?? 0) > 0 ||
    (!one.lit && draws(all, one) && !onlyLines(one))
  );
}

/**
 * Where what `index` shows begins, in `rtl`'s direction: the first edge, fill, icon or line of
 * text among it and what it holds, or null when it shows none of them that way.
 */
function inkStart(
  all: readonly Drawn[],
  index: number,
  rtl: boolean,
  children: Map<number, number[]>,
): number | null {
  const one = all[index];
  if (one === undefined) return null;
  // What an edge, a fill or an icon holds starts after it, so the search stops there.
  if (edged(all, one, rtl)) return startOf(one.box, rtl);
  // What a block pushes to the column's end starts wherever its width puts it.
  if (one.pushes === (rtl ? "left" : "right")) return null;
  const text = one.line === null ? null : one.line[rtl ? 1 : 0];
  const starts = [
    text,
    ...(children.get(index) ?? []).map((child) => inkStart(all, child, rtl, children)),
  ];
  const found = starts.filter((start): start is number => start !== null);
  if (found.length === 0) return null;
  return rtl ? Math.max(...found) : Math.min(...found);
}

/** Siblings stacked in a column whose content starts a few pixels apart, off one line. */
export function lineFaults(all: readonly Drawn[]): string[] {
  const children = childrenOf(all);
  const faults: string[] = [];
  for (const [parent, members] of children) {
    if (members.length < 2 || !stacked(all, members)) continue;
    // A column starts on the side its own direction reads from, whatever its parts are written in.
    const rtl = all[parent]?.rtl === true;
    const boxes = members.map((index) => all[index]?.box).filter((box) => box !== undefined);
    // A centred stack starts each row wherever its width puts it, and moves its end as far.
    if (
      spread(boxes.map((box) => box.x + box.width / 2)) <= 1 &&
      Math.abs(spread(boxes.map((box) => box.x)) - spread(boxes.map((box) => box.x + box.width))) <=
        0.5 &&
      new Set(boxes.map((box) => Math.round(box.width))).size > 1
    )
      continue;
    const starts = members.flatMap((index) => {
      const start = inkStart(all, index, rtl, children);
      return start === null ? [] : [{ index, start }];
    });
    const pair = starts
      .flatMap((a, at) => starts.slice(at + 1).map((b) => [a, b] as const))
      .find(([a, b]) => Math.abs(a.start - b.start) > 0.5 && Math.abs(a.start - b.start) < NEAR);
    if (pair !== undefined)
      faults.push(
        `${all[pair[0].index]?.name} starts at ${pair[0].start.toFixed(1)}, and ${all[pair[1].index]?.name} at ${pair[1].start.toFixed(1)}: off one line`,
      );
  }
  return faults;
}

/** The rows of `group` without the border on `side` that other rows of it have. */
function missingBorders(all: readonly Drawn[], group: readonly number[], side: number): string[] {
  const bordered = group.filter((index) => (all[index]?.borders[side] ?? 0) > 0);
  if (bordered.length < 2 || bordered.length === group.length) return [];
  return group.flatMap((index, at) => {
    const one = all[index];
    // The chosen row draws its own frame, so it and the line it touches may drop theirs.
    const touches =
      all[group[side === 0 ? at - 1 : side === 2 ? at + 1 : -1] ?? -1]?.current === true;
    const end = (side === 0 && at === 0) || (side === 2 && at === group.length - 1);
    if (one === undefined || one.current || touches || end || one.borders[side] !== 0) return [];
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

/** How well the edge of a field shows: its own, or that of the frame drawn around it. */
function frameContrast(all: readonly Drawn[], index: number): number {
  let best = 1;
  for (
    let at = all[index], depth = 0;
    at !== undefined && depth < 4;
    at = all[at.parent], depth += 1
  ) {
    const ground = groundOf(all, at.parent);
    if (at.borders.some((width) => width > 0))
      best = Math.max(best, contrast(at.borderColour, ground) ?? 1);
    if (opaque(at.fill)) best = Math.max(best, contrast(at.fill, ground) ?? 1);
    if (best >= 3) return best;
  }
  return best;
}

/** A box that a control inside it mostly fills, so its corners show on the control's hover. */
function heldByControl(all: readonly Drawn[], index: number): boolean {
  const box = all[index]?.box;
  if (box === undefined) return false;
  return all.some((one, at) => {
    if (one.control === "" || one.box.width * one.box.height < (box.width * box.height) / 2)
      return false;
    for (let up = all[at]; up !== undefined; up = all[up.parent])
      if (up.parent === index) return true;
    return false;
  });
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
    if (boxed && one.control === "" && !draws(all, one) && !heldByControl(all, index))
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
    const round = one.radius * 2 >= Math.min(one.box.width, one.box.height) - 1;
    if (!RADII.includes(Math.round(one.radius)) && !round)
      faults.add(`${one.name} has corners of ${one.radius} px, off the scale ${RADII.join(", ")}`);
    for (const space of [...one.padding, one.gap])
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
    ...gapFaults(all),
    ...edgeFaults(all),
    ...nestingFaults(all),
    ...spillFaults(all),
    ...scaleFaults(all),
  ];
}
