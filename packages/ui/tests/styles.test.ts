// The colour tokens of every look a person can pick, read from the sheet itself: text on each
// ground keeps WCAG's ratio, and the stronger contrast keeps the higher one (DESIGN.md, Colour).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const css = readFileSync(join(import.meta.dirname, "..", "src", "styles.css"), "utf8");
const DARK = "@media (prefers-color-scheme: dark) {";

type Tokens = Readonly<Record<string, string>>;

/** The colours a rule sets, by name, from the first rule of `sheet` whose selectors hold `selector`. */
function rule(sheet: string, selector: string): Tokens {
  const at = sheet.indexOf(selector);
  assert.notEqual(at, -1, `no rule for ${selector}`);
  const body = sheet.slice(sheet.indexOf("{", at), sheet.indexOf("}", at));
  return Object.fromEntries(
    [...body.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)].map(([, name = "", value = ""]) => [
      name,
      value,
    ]),
  );
}

/** The other colours a person can choose. Each changes what it names, over the first look. */
const THEMES = ["slate", "pine", "plum"] as const;

const dark = css.slice(css.indexOf(DARK));
const light = css.slice(css.indexOf("\n:root,"), css.indexOf(DARK));
const LOOKS = [
  ["light", light, "\n:root,"],
  ["dark", dark, ":root,"],
] as const;
const MORE = ':root[data-contrast="more"]';

/**
 * The colours of `theme` in a look, merged as the browser merges them. The light rules hold in the
 * dark too: a stronger selector wins over any look, and between equal ones the later rule wins.
 */
function themed(sheet: string, theme: string, more: boolean): Tokens {
  const looks = LOOKS.filter(([, own]) => own === light || own === sheet);
  const inEach = (selector: string) => looks.map(([, own]) => rule(own, selector));
  const plain = looks.flatMap(([, own, base]) => [
    rule(own, base),
    ...(theme === "paper"
      ? []
      : [rule(own, `\n${own === dark ? "  " : ""}[data-theme="${theme}"] {`)]),
  ]);
  const strong = theme === "paper" ? [] : inEach(`${MORE}[data-theme="${theme}"]`);
  const layers = more ? [...plain, ...inEach(`${MORE} {`), ...strong] : plain;
  return Object.fromEntries(layers.flatMap((layer) => Object.entries(layer)));
}

function luminance(hex: string): number {
  const channel = (start: number) => linear(part(hex, start) / 255);
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(one: string, other: string): number {
  const [low = 0, high = 0] = [luminance(one), luminance(other)].toSorted((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

const GROUNDS = ["surface", "sunken", "raised", "paper"] as const;
const TEXTS = [
  "ink",
  "ink-muted",
  "link",
  "attention",
  "success",
  "danger",
  "progress",
  "ready",
  "interview",
] as const;
/** The companies' own colours, on the marks of their AI tools. */
const MARKS = ["mark-claude", "mark-antigravity", "mark-kiro"] as const;
/** What is drawn as an icon alone: ApplyCalm's mark, what needs the person, and each page. */
const PAGES = ["copper", "indigo", "green", "pink", "sky", "teal"].map((name) => `hue-${name}`);
const OWN_ICONS = ["accent", "attention-icon", ...PAGES];
const ICONS = [...MARKS, ...OWN_ICONS];
/** The fills that carry words, on a button, a ticked box and a switch. */
const FILLS = ["action", "stop"] as const;
/** The part of a pressed or hovered fill that is its own colour, as the sheet mixes it with black. */
function litShare(fill: string): number {
  const mix = `--color-${fill}-lit: color-mix\\(in srgb, var\\(--${fill}\\) (\\d+)%, black\\);`;
  const share = new RegExp(mix).exec(css)?.[1];
  assert.ok(share !== undefined, `no mix with black for ${fill}`);
  return Number(share) / 100;
}

/** The colours that tell one Codex account from another, as a dot or under the initial. */
const ACCOUNTS = ["blue", "teal", "green", "amber", "red", "pink", "purple"].map(
  (name) => `account-${name}`,
);

const part = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);

/** `colour` as `share` of a mix over `ground`, as a tile's tint is drawn. */
function mixed(colour: string, ground: string, share: number): string {
  const channels = [1, 3, 5].map((at) =>
    Math.round(part(colour, at) * share + part(ground, at) * (1 - share))
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${channels.join("")}`;
}

/** The pairs of `tokens` that stay under `least`, each with its ratio. */
function tooClose(tokens: Tokens, texts: readonly string[], least: number): string[] {
  const pairs = texts.flatMap((text) => GROUNDS.map((ground) => [text, ground] as const));
  return pairs.flatMap(([text, ground]) => {
    const found = ratio(tokens[text] ?? "", tokens[ground] ?? "");
    return found >= least ? [] : [`${text} on ${ground}: ${found.toFixed(2)}`];
  });
}

for (const [name, sheet, theme] of LOOKS.flatMap(([look, from]) =>
  ["paper", ...THEMES].map((own) => [`${own}, ${look}`, from, own] as const),
)) {
  void test(`text and edges can be told from every ground (${name})`, () => {
    const tokens = themed(sheet, theme, false);
    assert.deepEqual(tooClose(tokens, TEXTS, 4.5), []);
    assert.deepEqual(tooClose(tokens, ["line-strong", ...ACCOUNTS, ...ICONS], 3), []);
    const initials = ACCOUNTS.map((own) => ratio(tokens["on-accent"] ?? "", tokens[own] ?? ""));
    assert.ok(
      initials.every((found) => found >= 4.5),
      initials.join(),
    );
  });

  void test(`words stay clear on a lit row and on a company's tile (${name})`, () => {
    const tokens = themed(sheet, theme, false);
    const lit = tokens["lit"] ?? "";
    const onLit = (names: readonly string[]) =>
      Math.min(...names.map((own) => ratio(tokens[own] ?? "", lit)));
    // On a lit row a link's blue and the attention colour are icons, never words.
    assert.ok(onLit(TEXTS.filter((text) => text !== "link" && text !== "attention")) >= 4.5);
    assert.ok(onLit([...ICONS, "link", "attention"]) >= 3);
  });

  void test(`a usage bar's fill, its track and the panel can be told apart (${name})`, () => {
    for (const more of [false, true]) {
      const tokens = themed(sheet, theme, more);
      const [fill = "", track = "", panel = ""] = ["link", "lit", "raised"].map(
        (own) => tokens[own],
      );
      assert.ok(ratio(fill, track) >= 4.5, `fill on track: ${ratio(fill, track)}`);
      const reached = ratio(tokens["attention-icon"] ?? "", track);
      assert.ok(reached >= 3, `a reached limit on track: ${reached}`);
      assert.ok(ratio(track, panel) >= 1.2, `track on panel: ${ratio(track, panel)}`);
    }
  });

  void test(`a filled button reads at rest, under the pointer and off (${name})`, () => {
    for (const more of [false, true]) {
      const tokens = themed(sheet, theme, more);
      for (const fill of FILLS) {
        const own = tokens[fill] ?? "";
        const words = tokens["on-action"] ?? "";
        const least = more ? 7 : 4.5;
        assert.ok(ratio(words, own) >= least, `${fill} at rest: ${ratio(words, own)}`);
        const lit = mixed(own, "#000000", litShare(fill));
        assert.ok(ratio(words, lit) >= 4.5, `${fill} under the pointer: ${ratio(words, lit)}`);
        for (const ground of GROUNDS)
          assert.ok(ratio(own, tokens[ground] ?? "") >= 3, `${fill} on ${ground}`);
      }
      // A button that is off keeps its words and its icon at the ratio of a control's border.
      assert.ok(ratio(tokens["line-strong"] ?? "", tokens["sunken"] ?? "") >= 3);
    }
  });

  void test(`More contrast keeps 7 to 1 for text, 4.5 for icons and 3 for every line (${name})`, () => {
    const tokens = themed(sheet, theme, true);
    assert.deepEqual(tooClose(tokens, TEXTS, 7), []);
    assert.deepEqual(tooClose(tokens, ["line-strong", ...OWN_ICONS], 4.5), []);
    assert.deepEqual(tooClose(tokens, ["line"], 3), []);
    // A chosen or hovered row keeps its light fill, so its words stay as clear as they were.
    const onLit = TEXTS.map((text) => ratio(tokens[text] ?? "", tokens["lit"] ?? ""));
    assert.ok(
      onLit.every((found) => found >= 4.5),
      onLit.join(),
    );
  });
}

const linear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
/** What people with no red and with no green cones see, on linear RGB (Machado and others, 2009). */
const EYES = {
  usual: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  "no red": [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  "no green": [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
} as const;

/** `hex` in OKLab as `eyes` see it, where equal steps look about equal. */
function seen(hex: string, eyes: keyof typeof EYES): readonly number[] {
  const rgb = [1, 3, 5].map((at) => linear(part(hex, at) / 255));
  const through = (row: readonly number[]) =>
    row.reduce((sum, weight, at) => sum + weight * (rgb[at] ?? 0), 0);
  const [r = 0, g = 0, b = 0] = [0, 3, 6].map((row) =>
    Math.min(1, Math.max(0, through(EYES[eyes].slice(row, row + 3)))),
  );
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const apart = (one: string, other: string, eyes: keyof typeof EYES): number =>
  Math.hypot(...seen(one, eyes).map((value, at) => value - (seen(other, eyes)[at] ?? 0)));

for (const [name, sheet] of LOOKS)
  void test(`the Applications icon is not the amber of what needs the person (${name})`, () => {
    for (const more of [false, true]) {
      const tokens = themed(sheet, "paper", more);
      for (const eyes of ["usual", "no red", "no green"] as const) {
        const found = apart(tokens["hue-copper"] ?? "", tokens["attention-icon"] ?? "", eyes);
        assert.ok(
          found >= 0.1,
          `${eyes}, ${more ? "more" : "usual"} contrast: ${found.toFixed(3)}`,
        );
      }
    }
  });

void test("each larger text size raises all five sizes, and keeps their order", () => {
  const SIZES = ["meta", "small", "body", "heading", "title"];
  const sizesIn = (sheet: string) =>
    SIZES.map((name) =>
      Number(new RegExp(`--(?:text|size)-${name}: \\D*(\\d+)px`).exec(sheet)?.[1]),
    );
  const after = (selector: string) => css.slice(css.indexOf(selector));
  const steps = [
    css,
    after(':root[data-text-size="large"]'),
    after(':root[data-text-size="larger"]'),
  ];
  const [standard = [], large = [], larger = []] = steps.map(sizesIn);
  assert.deepEqual(standard, [12, 13, 14, 16, 20]);
  for (const sizes of [standard, large, larger])
    assert.deepEqual(
      sizes,
      sizes.toSorted((a, b) => a - b),
    );
  assert.ok(
    large.every((size, at) => size > (standard[at] ?? Infinity)),
    large.join(),
  );
  assert.ok(
    larger.every((size, at) => size > (large[at] ?? Infinity)),
    larger.join(),
  );
});
