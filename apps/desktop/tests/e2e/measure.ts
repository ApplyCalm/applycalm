// The measured pass of DESIGN.md step 5: it reads a screen and names each fault CHECKS.md lists.
// The page-facts functions read the page. The judges here decide, so unit tests can feed them.
import type { Page } from "playwright-core";
import {
  type Box,
  clipped,
  cutAtStart,
  farFromStart,
  type IconFacts,
  icons,
  type Part,
  popupsAndPage,
  structure,
  type Structure,
  textColours,
  type TextColours,
  textRuns,
  type TextRun,
} from "./page-facts.ts";

/** Body text is a run this long or longer. Shorter runs, such as times and counts, may be 12 px. */
const BODY_LENGTH = 40;
const MACHINE_FORMS = [
  /\b\d{4}-\d{2}-\d{2}(?!\d)/,
  /\b\d{1,2}:\d{2}:\d{2}\b/,
  /\dT\d{2}:\d{2}/,
  /(?<![\d,.])\d{5,}(?![\d,.])/,
];
// An address, a file name or a phone number may hold long digits that are not a number.
const NOT_A_NUMBER = /[/@]|\.\w{2,4}\b|^\+\d/;
const POINTING =
  /lucide-[\w-]*(left|right)|lucide-(send|send-horizontal|reply|forward|undo|redo)\b/;

export function textFaults(runs: readonly TextRun[]): string[] {
  const faults: string[] = [];
  for (const run of runs) {
    if (run.size < 12) faults.push(`Text under 12 px (${run.size} px): "${run.text}"`);
    else if (run.size < 13 && run.text.length >= BODY_LENGTH)
      faults.push(`Body text under 13 px (${run.size} px): "${run.text}"`);
    const machine = MACHINE_FORMS.find((form) => form.test(run.text));
    if (machine !== undefined && !NOT_A_NUMBER.test(run.text))
      faults.push(`A date, a time or a number in the machine's form: "${run.text}"`);
    if (run.weight > 500 && !run.heavyAllowed)
      faults.push(`Weight ${run.weight} outside the open application's role: "${run.text}"`);
  }
  return faults;
}

function overlap(a: Box, b: Box): boolean {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 3 && height > 3;
}

export function overlapFaults(runs: readonly TextRun[]): string[] {
  const faults: string[] = [];
  runs.forEach((run, index) => {
    const other = runs
      .slice(index + 1)
      .find(
        (next) =>
          next.owner !== run.owner && run.boxes.some((a) => next.boxes.some((b) => overlap(a, b))),
      );
    if (other !== undefined) faults.push(`"${run.text}" sits over "${other.text}"`);
  });
  return faults;
}

export function structureFaults(found: Structure): string[] {
  const faults: string[] = [];
  const firsts = found.headings.filter((level) => level === 1).length;
  if (firsts !== 1) faults.push(`${firsts} first-level headings, not one`);
  found.headings.forEach((level, index) => {
    const before = index === 0 ? 0 : (found.headings[index - 1] ?? 0);
    if (level > before + 1) faults.push(`A heading of level ${level} after level ${before}`);
  });
  for (const group of found.crowded) faults.push(`More than one current entry in ${group}`);
  for (const labels of found.forms) {
    const twice = labels.filter((label, index) => labels.indexOf(label) !== index);
    for (const label of new Set(twice)) faults.push(`Two fields labelled "${label}" in one form`);
  }
  if (found.navigation === 0 && !found.sidebarButton)
    faults.push("No navigation, and no button that shows the sidebar");
  return faults;
}

/**
 * The frame names the product in its sidebar, which hides behind its button in a narrow window,
 * and under an open dialog's backdrop, as the owner chose on 2026-12-02.
 */
export function nameFaults(
  runs: readonly TextRun[],
  product: string,
  sidebarCovered: boolean,
): string[] {
  if (sidebarCovered || runs.some((run) => run.text === product)) return [];
  return [`Nothing names the product ${product}`];
}

function channels(colour: string): readonly number[] | undefined {
  const match = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(colour);
  if (match === null) return undefined;
  return match.slice(1).map((part) => (part === undefined ? 1 : Number(part)));
}

function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of two opaque colours written as rgb(), from WCAG 2.2. */
export function contrast(first: string, second: string): number | undefined {
  const a = channels(first);
  const b = channels(second);
  if (a === undefined || b === undefined || a[3] !== 1 || b[3] !== 1) return undefined;
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

export function iconFaults(found: readonly IconFacts[], rtl: boolean): string[] {
  const faults: string[] = [];
  for (const icon of found) {
    const ratio = contrast(icon.color, icon.background);
    if (ratio === undefined)
      faults.push(`Cannot read the colours of ${icon.name}: ${icon.color} on ${icon.background}`);
    else if (ratio < 3) faults.push(`${icon.name} has a contrast of ${ratio.toFixed(2)} to 1`);
    const flipped = icon.scale.startsWith("-") || icon.transform.startsWith("matrix(-1");
    if (rtl && POINTING.test(icon.name) && !flipped)
      faults.push(`${icon.name} points the English way`);
  }
  const sizes = [
    ...new Set(
      found.filter((icon) => icon.name.includes("lucide")).map((icon) => Math.round(icon.size)),
    ),
  ].toSorted((a, b) => a - b);
  if (sizes.length > 1) faults.push(`Icons in ${sizes.length} sizes: ${sizes.join(", ")} px`);
  return faults;
}

/** Each marked part must start as far from the start edge in Arabic as in English. */
export function mirrorFaults(english: readonly Part[], arabic: readonly Part[]): string[] {
  const faults: string[] = [];
  for (const part of english) {
    const other = arabic.find((candidate) => candidate.part === part.part);
    if (other === undefined) faults.push(`The Arabic page has no ${part.part}`);
    else if (Math.abs(other.start - part.start) > 1)
      faults.push(`${part.part} starts at ${other.start} in Arabic and ${part.start} in English`);
  }
  return faults;
}

export function popupFaults(popups: readonly Box[], page: Box | undefined): string[] {
  if (page === undefined) return [];
  return popups.filter((popup) => overlap(popup, page)).map(() => "A popup lies over the page");
}

interface AxeFinding {
  readonly id: string;
  readonly targets: readonly string[];
}

interface AxeResult {
  readonly findings: readonly AxeFinding[];
  /** Text axe would not judge because it is one or two characters, such as a count. */
  readonly shortText: readonly string[];
}

/** Short text that axe would not judge needs 4.5 to 1, as any other text. */
export function shortTextFaults(found: readonly TextColours[]): string[] {
  return found
    .filter((text) => (contrast(text.color, text.background) ?? 0) < 4.5)
    .map(
      (text) => `Short text under 4.5 to 1: ${text.target} is ${text.color} on ${text.background}`,
    );
}

interface AxeRule {
  readonly id: string;
  readonly nodes: readonly {
    readonly target: unknown[];
    readonly any: readonly { readonly data?: { readonly messageKey?: string } | null }[];
  }[];
}

interface Axe {
  readonly run: (
    context: unknown,
    options: unknown,
  ) => Promise<{
    readonly violations: readonly AxeRule[];
    readonly incomplete: readonly AxeRule[];
  }>;
}

declare global {
  interface Window {
    /** Set by the test build's copy of axe-core, which the measured pass loads. */
    readonly axe: Axe;
  }
}

/** A part axe could not decide on, with axe's reason. */
interface Undecided {
  readonly rule: string;
  readonly reason: string;
  readonly target: string;
}

/** Runs in the page: axe-core's findings for WCAG 2.2 A and AA, and what it could not decide. */
async function runAxe(): Promise<{ violations: AxeFinding[]; undecided: Undecided[] }> {
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
  // Base UI's focus guards are hidden from screen readers and pass the focus on at once.
  const context = { exclude: [["[data-base-ui-focus-guard]"]] };
  const result = await window.axe.run(context, { runOnly: { type: "tag", values: tags } });
  return {
    violations: result.violations.map((rule) => ({
      id: rule.id,
      targets: rule.nodes.map((node) => node.target.join(" ")),
    })),
    undecided: result.incomplete.flatMap((rule) =>
      rule.nodes.map((node) => ({
        rule: rule.id,
        reason: node.any[0]?.data?.messageKey ?? "no reason",
        target: node.target.join(" "),
      })),
    ),
  };
}

/**
 * Runs in the page: which of the empty fields a part covers. axe asks for an empty field to be
 * weighed with a value entered, so each holds one for a second run, and bgOverlap is axe's answer.
 */
async function coveredWhenFilled(selectors: readonly string[]): Promise<string[]> {
  const SAMPLE = "Sample";
  // A selector that names no single field stays a finding.
  const fields = selectors.flatMap((selector) => {
    const found = document.querySelectorAll(selector);
    const [field] = found;
    const isField = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
    return found.length === 1 && isField ? [{ selector, field, before: field.value }] : [];
  });
  for (const { field } of fields) field.value = SAMPLE;
  // So does a field that takes no words, such as one for a number.
  const filled = fields.filter(({ field }) => field.value === SAMPLE);
  try {
    const rule = { runOnly: { type: "rule", values: ["color-contrast"] } };
    const result = await window.axe.run(document, rule);
    const changed = filled.find(({ field }) => field.value !== SAMPLE);
    if (changed !== undefined)
      throw new Error(`The page changed ${changed.selector} while axe weighed it`);
    const overlapped = new Set(
      result.incomplete
        .flatMap(({ nodes }) => nodes)
        .filter((node) => node.any[0]?.data?.messageKey === "bgOverlap")
        .map((node) => node.target.join(" ")),
    );
    return filled.map(({ selector }) => selector).filter((selector) => overlapped.has(selector));
  } finally {
    for (const { field, before } of fields) field.value = before;
  }
}

/** Every finding of axe-core for WCAG 2.2 A and AA, including what it could not decide. */
export async function axeFindings(page: Page): Promise<AxeResult> {
  if (!(await page.evaluate(() => "axe" in window)))
    await page.addScriptTag({ url: "./axe.min.js" });
  const { violations, undecided } = await page.evaluate(runAxe);
  const targetsFor = (reason: string) =>
    undecided.filter((part) => part.reason === reason).map((part) => part.target);
  // axe names an empty field emptyValue whatever stopped it from weighing the field.
  const empty = targetsFor("emptyValue");
  const covered = empty.length === 0 ? [] : await page.evaluate(coveredWhenFilled, empty);
  // Text an open menu or the sidebar covers cannot be seen, so axe cannot weigh its colours
  // (bgOverlap). The text on top is measured, and so is text that shows through. Short text
  // is measured by shortTextFaults.
  const kept = undecided.filter(
    ({ reason, target }) =>
      reason !== "bgOverlap" &&
      reason !== "shortTextContent" &&
      !(reason === "emptyValue" && covered.includes(target)),
  );
  const unsure = kept.map(({ rule, reason, target }) => ({
    id: `${rule} (could not decide: ${reason})`,
    targets: [target],
  }));
  return { findings: [...violations, ...unsure], shortText: targetsFor("shortTextContent") };
}

/** Every fault of the measured pass on the page as it is now, plus its parts for mirror checks. */
export async function measureWithParts(
  page: Page,
): Promise<{ readonly faults: string[]; readonly parts: readonly Part[] }> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const [runs, rtl, open, found, clip, startCut, far, iconList] = await Promise.all([
    page.evaluate(textRuns),
    page.evaluate(() => document.documentElement.dir === "rtl"),
    page.evaluate(popupsAndPage),
    page.evaluate(structure),
    page.evaluate(clipped),
    page.evaluate(cutAtStart),
    page.evaluate(farFromStart),
    page.evaluate(icons),
  ]);
  // After the others, which must not read a field while it holds the value axe weighs it with.
  const axe = await axeFindings(page);
  const shortColours =
    axe.shortText.length === 0 ? [] : await page.evaluate(textColours, axe.shortText);
  return {
    parts: found.parts,
    faults: [
      ...nameFaults(
        runs,
        "ApplyCalm",
        (found.navigation === 0 && found.sidebarButton) || found.dialog,
      ),
      ...textFaults(runs),
      ...overlapFaults(runs),
      ...structureFaults(found),
      ...clip.map((name) => `Cut off or scrolls sideways: ${name}`),
      ...startCut.map((name) => `Cut at its beginning: ${name}`),
      ...far.map((name) => `Starts at the far edge: ${name}`),
      ...iconFaults(iconList, rtl),
      ...popupFaults(open.popups, open.page),
      ...axe.findings.map((rule) => `axe ${rule.id}: ${rule.targets.join(", ")}`),
      ...shortTextFaults(shortColours),
    ],
  };
}

/** Every fault of the measured pass on the page as it is now, apart from mirroring. */
export const measure = (page: Page): Promise<string[]> =>
  measureWithParts(page).then((measured) => measured.faults);
