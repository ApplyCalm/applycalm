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

/** The colours of `theme` in a look, as the page gets them: its rule comes after the first look's. */
function themed(sheet: string, base: string, theme: string, more: boolean): Tokens {
  const own =
    theme === "paper"
      ? {}
      : rule(sheet, `\n${sheet === dark ? "  " : ""}[data-theme="${theme}"] {`);
  const strong = theme === "paper" ? {} : rule(sheet, `${MORE}[data-theme="${theme}"]`);
  const plain = { ...rule(sheet, base), ...own };
  return more ? { ...plain, ...rule(sheet, `${MORE} {`), ...strong } : plain;
}

function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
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
  "accent",
  "attention",
  "success",
  "danger",
  "progress",
  "ready",
  "interview",
] as const;
/** The companies' own colours, on the marks of their AI tools. */
const MARKS = ["mark-claude", "mark-antigravity", "mark-kiro"] as const;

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
  const pairs = [
    ...texts.flatMap((text) => GROUNDS.map((ground) => [text, ground] as const)),
    ...(least >= 4.5
      ? ([
          ["accent-ink", "accent-soft"],
          ["on-accent", "accent"],
        ] as const)
      : []),
  ];
  return pairs.flatMap(([text, ground]) => {
    const found = ratio(tokens[text] ?? "", tokens[ground] ?? "");
    return found >= least ? [] : [`${text} on ${ground}: ${found.toFixed(2)}`];
  });
}

for (const [name, sheet, base, theme] of LOOKS.flatMap(([look, ...from]) =>
  ["paper", ...THEMES].map((own) => [`${own}, ${look}`, ...from, own] as const),
)) {
  void test(`text and edges can be told from every ground (${name})`, () => {
    const tokens = themed(sheet, base, theme, false);
    assert.deepEqual(tooClose(tokens, TEXTS, 4.5), []);
    assert.deepEqual(tooClose(tokens, ["line-strong", ...ACCOUNTS, ...MARKS], 3), []);
    const initials = ACCOUNTS.map((own) => ratio(tokens["on-accent"] ?? "", tokens[own] ?? ""));
    assert.ok(
      initials.every((found) => found >= 4.5),
      initials.join(),
    );
  });

  void test(`words stay clear on a lit row and on a company's tile (${name})`, () => {
    const tokens = themed(sheet, base, theme, false);
    const lit = tokens["lit"] ?? "";
    const onLit = (names: readonly string[]) =>
      Math.min(...names.map((own) => ratio(tokens[own] ?? "", lit)));
    // On a lit row the accent and the attention colour are icons, never words.
    assert.ok(onLit(TEXTS.filter((text) => text !== "accent" && text !== "attention")) >= 4.5);
    assert.ok(onLit([...MARKS, "accent", "attention"]) >= 3);
    const letters = ACCOUNTS.flatMap((own) =>
      [...GROUNDS, "lit"].map((ground) => {
        const colour = tokens[own] ?? "";
        return ratio(colour, mixed(colour, tokens[ground] ?? "", 0.1));
      }),
    );
    assert.ok(Math.min(...letters) >= 4.5, letters.map((found) => found.toFixed(2)).join());
  });

  void test(`More contrast keeps 7 to 1 for text and 3 to 1 for every line (${name})`, () => {
    const tokens = themed(sheet, base, theme, true);
    assert.deepEqual(tooClose(tokens, TEXTS, 7), []);
    assert.deepEqual(tooClose(tokens, ["line-strong"], 4.5), []);
    assert.deepEqual(tooClose(tokens, ["line"], 3), []);
    // A chosen or hovered row keeps its light fill, so its words stay as clear as they were.
    const onLit = TEXTS.map((text) => ratio(tokens[text] ?? "", tokens["lit"] ?? ""));
    assert.ok(
      onLit.every((found) => found >= 4.5),
      onLit.join(),
    );
  });
}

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
