// Made-up page parts the judges' unit tests feed them, each drawn as the page would tell of it.
import type { Drawn } from "./design-facts.ts";

export const WHITE = "rgb(255, 255, 255)";
export const CLEAR = "rgba(0, 0, 0, 0)";
export const LINE = "rgb(222, 218, 209)";
export const LINE_STRONG = "rgb(140, 135, 124)";

/** A drawn element: by default a plain block on white that draws nothing of its own. */
export const block = (parent: number, x: number, y: number, more: Partial<Drawn> = {}): Drawn => ({
  parent,
  name: `div "${x},${y}"`,
  kind: "div|||",
  box: { x, y, width: 200, height: 24 },
  rtl: false,
  line: null,
  band: null,
  pushes: "",
  icon: false,
  borders: [0, 0, 0, 0],
  borderColours: [LINE, LINE, LINE, LINE],
  sits: "",
  fill: CLEAR,
  shadow: false,
  radius: 0,
  corners: [0, 0, 0, 0],
  padding: [0, 0, 0, 0],
  gap: 0,
  columnGap: 0,
  control: "",
  pressable: false,
  off: false,
  cursor: "auto",
  current: false,
  lit: false,
  hoverFill: CLEAR,
  hoverShadow: false,
  clips: false,
  floats: false,
  sticks: false,
  ...more,
});
export const page = block(-1, 0, 0, { box: { x: 0, y: 0, width: 1280, height: 800 }, fill: WHITE });
export const text = (parent: number, x: number, y: number, more: Partial<Drawn> = {}): Drawn =>
  block(parent, x, y, { line: [x, x + 120], ...more });
export const narrower = (x: number, y: number, width: number): Drawn =>
  text(0, x, y, { box: { x, y, width, height: 24 } });
export const rtl = (one: Drawn): Drawn => ({ ...one, rtl: true });
export const rows = (lines: readonly (readonly number[])[], more: Partial<Drawn> = {}): Drawn[] =>
  lines.map((borders, at) => block(0, 16, 40 * at, { borders, kind: "li|||", ...more }));

/** A row of tabs side by side, each 100 px wide, with the borders `lines` gives. */
export const tabs = (lines: readonly (readonly number[])[]) => [
  page,
  ...lines.map((borders, at) =>
    block(0, 16 + 100 * at, 0, {
      borders,
      kind: "li|||",
      box: { x: 16 + 100 * at, y: 0, width: 100, height: 24 },
    }),
  ),
];
