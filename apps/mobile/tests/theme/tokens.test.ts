import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type Colours, COLOURS } from "../../src/theme/tokens.ts";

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

void test("every colour is the desktop's, in light and in dark", () => {
  const sheets = {
    light: desktops(':root,\n[data-theme="paper"],'),
    dark: desktops('  :root,\n  [data-theme="paper"] {\n    color-scheme: dark'),
  };
  for (const theme of ["light", "dark"] as const)
    for (const [name, value] of Object.entries(COLOURS[theme]))
      assert.equal(value, sheets[theme].get(cssName(name)), `${theme} ${name}`);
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

void test("text and control borders stand out from every ground they sit on", () => {
  const words: readonly (keyof Colours)[] = ["ink", "inkMuted", "accent", "danger"];
  for (const colours of Object.values(COLOURS)) {
    for (const ground of [colours.surface, colours.raised, colours.sunken]) {
      for (const word of words) assert(contrast(colours[word], ground) >= 4.5, `${word} ${ground}`);
      assert(contrast(colours.lineStrong, ground) >= 3);
    }
    assert(contrast(colours.onAccent, colours.accent) >= 4.5);
  }
});
