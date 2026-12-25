import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  type Colours,
  COLOURS,
  LINE_HEIGHT,
  ROW_PRESSED,
  SIZE,
  STEP_DONE,
  TILE,
  WEIGHT,
} from "../../src/theme/tokens.ts";
import { APPROVED } from "./approved.ts";

const sheet = readFileSync(
  join(import.meta.dirname, "../../../../packages/ui/src/styles.css"),
  "utf8",
);
/** The values the desktop's sheet writes for its first look, after `start`. */
function desktops(start: string): Map<string, string> {
  const from = sheet.indexOf(start);
  assert(from >= 0);
  const block = sheet.slice(from, sheet.indexOf("}", from));
  return new Map(
    [...block.matchAll(/--([\w-]+):\s*(#\w+);/g)].map(([, name = "", v = ""]) => [name, v]),
  );
}
const cssName = (name: string) => name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const SHEETS = {
  light: desktops(':root,\n[data-theme="paper"],'),
  dark: desktops('  :root,\n  [data-theme="paper"] {\n    color-scheme: dark'),
};
const THEMES = ["light", "dark"] as const;
/** What the desktop calls each colour of a tile. The orange is the approved drawing's own. */
const HUES = {
  blue: "hue-sky",
  teal: "hue-teal",
  green: "hue-green",
  red: "hue-coral",
  pink: "hue-pink",
  purple: "hue-indigo",
} as const;

void test("every colour is the desktop's, in light and in dark", () => {
  for (const theme of THEMES) {
    const approved = new Map<string, string>(Object.entries(APPROVED[theme]));
    for (const [name, value] of Object.entries(COLOURS[theme])) {
      const css = cssName(name);
      assert.equal(value, SHEETS[theme].get(css) ?? approved.get(css), `${theme} ${name}`);
    }
  }
});

void test("the approved colours stay the desktop's once its sheet has them", () => {
  for (const theme of THEMES)
    for (const [name, value] of Object.entries(APPROVED[theme]))
      assert.equal(SHEETS[theme].get(name) ?? value, value, `${theme} ${name}`);
});

void test("a company's tile has the desktop's own colours", () => {
  for (const [name, hue] of Object.entries(HUES))
    assert.equal(new Map(Object.entries(TILE)).get(name), APPROVED.light[hue], name);
  assert.equal(TILE.amber, "#ce6601");
});

void test("the sizes are the approved seven, and Arabic lines have more room", () => {
  assert.deepEqual(Object.values(SIZE), [11, 13, 15, 17, 20, 24, 34]);
  assert.deepEqual(WEIGHT, { regular: "400", medium: "500", strong: "600", bold: "700" });
  assert(LINE_HEIGHT.ar > LINE_HEIGHT.en);
});

function brightness(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
function contrast(one: string, two: string): number {
  const [low = 0, high = 0] = [brightness(one), brightness(two)].toSorted((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

void test("text and icons stand out from every ground they sit on", () => {
  const words: readonly (keyof Colours)[] = [
    "ink",
    "inkMuted",
    "link",
    "attention",
    "ready",
    "success",
    "danger",
    "progress",
  ];
  for (const colours of Object.values(COLOURS)) {
    for (const ground of [colours.raised, colours.sunken]) {
      for (const word of words) assert(contrast(colours[word], ground) >= 4.5, `${word} ${ground}`);
      assert(contrast(colours.lineStrong, ground) >= 3);
      // The edge of a chosen option and the ground of a switch that is on.
      assert(contrast(colours.action, ground) >= 3, `action ${ground}`);
    }
    // The row of an application says how it stands, also under a finger.
    for (const word of words)
      assert(contrast(colours[word], colours[ROW_PRESSED]) >= 4.5, `${word} on a pressed row`);
    // Any other pressed row, a mark's own ground and the chosen part of a control.
    for (const word of ["ink", "inkMuted", "link"] as const)
      assert(contrast(colours[word], colours.lit) >= 4.5, `${word} on lit`);
    for (const ground of [colours.action, colours.stop])
      assert(contrast(colours.onAction, ground) >= 4.5);
  }
});

void test("a step that is done stands out from the page, and its white tick from the step", () => {
  for (const theme of THEMES) {
    const { sunken, onAction } = COLOURS[theme];
    assert(contrast(STEP_DONE[theme], sunken) >= 3, theme);
    assert(contrast(onAction, STEP_DONE[theme]) >= 3, theme);
  }
});

void test("a white letter or icon stands out from every tile", () => {
  for (const [name, tile] of Object.entries(TILE))
    assert(contrast(COLOURS.light.onAction, tile) >= 3, name);
});
