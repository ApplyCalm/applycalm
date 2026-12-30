// The measured pass of DESIGN.md step 5: it reads a screen and names each fault CHECKS.md lists.
// The page-facts functions read the page. The judges here decide, so unit tests can feed them.
import type { Page } from "playwright-core";
import {
  type Box,
  clipped,
  cutAtStart,
  farFromStart,
  fieldFaults,
  fieldNames,
  hiddenLines,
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
// An address, a file name or a phone number may hold long digits that are not a number. Each
// excuses its own alone, as a date may stand beside it. A phone number has 7 to 15 digits.
const NO_NUMBER =
  /\S*[/@]\S*|\S+\.[a-z]\w{1,3}\b|\+(?:[ ().-]{0,2}(?!\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2})\d){7,15}(?!\d)/gi;

/** `text` without its addresses, file names and phone numbers. */
const besideNames = (text: string) => text.replace(NO_NUMBER, " ");
const POINTING =
  /lucide-[\w-]*(left|right)|lucide-(send|send-horizontal|reply|forward|undo|redo)\b/;

export function textFaults(runs: readonly TextRun[]): string[] {
  const faults: string[] = [];
  for (const run of runs) {
    if (run.size < 12) faults.push(`Text under 12 px (${run.size} px): "${run.text}"`);
    else if (run.size < 13 && run.text.length >= BODY_LENGTH)
      faults.push(`Body text under 13 px (${run.size} px): "${run.text}"`);
    // A phone number of which a menu hides a part is known by all of it.
    const seen = [run.text, run.whole].map(besideNames);
    if (seen.every((words) => MACHINE_FORMS.some((form) => form.test(words))))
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
    ...new Set(found.filter((icon) => icon.name.includes("lucide")).flatMap((icon) => icon.size)),
  ].toSorted((a, b) => a - b);
  if (sizes.length > 1) faults.push(`Icons in ${sizes.length} sizes: ${sizes.join(", ")} px`);
  return faults;
}

/** `parts` by their names, each name's in the order the page holds them. */
const byName = (parts: readonly Part[]) => Map.groupBy(parts, (part) => part.part);

const moved = (arabic: number, english: number) => Math.abs(arabic - english) > 1;

function pickerFaults(en: Part, ar: Part): string[] {
  if (!en.slot || !ar.slot) return ["Missing agent picker slot"];
  const faults = [];
  if (moved(en.slot.start, ar.slot.start) || moved(en.slot.end, ar.slot.end))
    faults.push("The agent picker slots do not mirror each other");
  if (!en.atEnd || moved(en.end, en.slot.end))
    faults.push("The English agent picker must end beside Send");
  if (ar.atEnd || moved(ar.start, ar.slot.start))
    faults.push("The Arabic agent picker must start at its slot's edge");
  return faults;
}

// Repeated parts pair in page order. A part at the end of its row mirrors by its end edge
// because its start moves with the translated text (owner, 2026-12-08).
export function mirrorFaults(english: readonly Part[], arabic: readonly Part[]): string[] {
  const [first, second] = [byName(english), byName(arabic)];
  return [...new Set([...first.keys(), ...second.keys()])].flatMap((name) => {
    const [mine, others] = [first.get(name) ?? [], second.get(name) ?? []];
    if (others.length === 0) return [`The Arabic page has no ${name}`];
    if (mine.length === 0) return [`The English page has no ${name}`];
    const pairs = mine.flatMap((part, at) => {
      const other = others[at];
      return other === undefined ? [] : pairFaults(part, other);
    });
    return mine.length === others.length
      ? pairs
      : [...pairs, `${name} counts ${others.length} in Arabic and ${mine.length} in English`];
  });
}

function pairFaults(en: Part, ar: Part): string[] {
  if (en.part === "agent-picker") return pickerFaults(en, ar);
  if (ar.atEnd !== en.atEnd)
    return [`${en.part} is marked as at its row's end in one language only`];
  const edge = (of: Part) => (en.atEnd ? of.end : of.start);
  if (!moved(edge(ar), edge(en))) return [];
  return [
    `${en.part} ${en.atEnd ? "ends" : "starts"} at ${edge(ar)} in Arabic and ${edge(en)} in English`,
  ];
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
  /** Text axe would not judge: one character, such as a count, or an empty field under a menu. */
  readonly unjudged: readonly string[];
}

/** Text that axe would not judge needs 4.5 to 1, as any other text. */
export function unjudgedFaults(found: readonly TextColours[]): string[] {
  return found
    .filter((text) => (contrast(text.color, text.background) ?? 0) < 4.5)
    .map((text) => `Text under 4.5 to 1: ${text.target} is ${text.color} on ${text.background}`);
}

interface AxeRule {
  readonly id: string;
  readonly nodes: readonly {
    readonly target: unknown[];
    readonly any: readonly {
      readonly data?: { readonly messageKey?: string; readonly contrastRatio?: number } | null;
    }[];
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

type AxeRun = Awaited<ReturnType<Axe["run"]>>;

/**
 * What axe-core finds for WCAG 2.2 A and AA. axe skips an inert part, yet the part still shows, as
 * the page behind an open dropdown does, so its colours are read again with each part lifted.
 */
async function axeRun(): Promise<AxeRun> {
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
  // Base UI's focus guards are hidden from screen readers and pass the focus on at once.
  const context = { exclude: [["[data-base-ui-focus-guard]"]] };
  const result = await window.axe.run(context, { runOnly: { type: "tag", values: tags } });
  const inert = [...document.querySelectorAll<HTMLElement>("[inert]")];
  if (inert.length === 0) return result;
  for (const part of inert) part.inert = false;
  try {
    const only = { runOnly: { type: "rule", values: ["color-contrast"] } };
    const seen = await window.axe.run(context, only);
    return {
      violations: [
        ...result.violations.filter((rule) => rule.id !== "color-contrast"),
        ...seen.violations,
      ],
      incomplete: [
        ...result.incomplete.filter((rule) => rule.id !== "color-contrast"),
        ...seen.incomplete,
      ],
    };
  } finally {
    for (const part of inert) part.inert = true;
  }
}

/** Every finding of axe-core for WCAG 2.2 A and AA, including what it could not decide. */
export async function axeFindings(page: Page): Promise<AxeResult> {
  if (!(await page.evaluate(() => "axe" in window)))
    await page.addScriptTag({ url: "./axe.min.js" });
  const found = await page.evaluate(axeRun);
  return page.evaluate((result) => {
    // Text an open menu or the sidebar covers cannot be seen, so axe cannot weigh its colours
    // (bgOverlap). The text on top is measured, and so is text that shows through. Short text
    // is measured by unjudgedFaults.
    const unjudged = result.incomplete
      .flatMap((rule) => rule.nodes)
      .filter((node) => node.any[0]?.data?.messageKey === "shortTextContent")
      .map((node) => node.target.join(" "));
    // axe names an empty field it could not weigh emptyValue, whatever stopped it. When the part
    // on top at its middle is in a menu the field is not in, unjudgedFaults weighs the field. Under
    // any other part, such as a see-through layer or the sidebar sheet, it is a finding.
    const undecided = result.incomplete
      .map((rule) => ({
        ...rule,
        nodes: rule.nodes.filter(({ target, any }) => {
          const data = any[0]?.data;
          if (data?.messageKey === "bgOverlap" || data?.messageKey === "shortTextContent")
            return false;
          if (data?.messageKey !== "emptyValue" || data.contrastRatio !== 0) return true;
          const [selector] = target;
          if (target.length !== 1 || typeof selector !== "string") return true;
          const fields = document.querySelectorAll(selector);
          const [field] = fields;
          if (fields.length !== 1 || field === undefined) return true;
          const box = field.getBoundingClientRect();
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          // A picker's list lies over the page as a menu does.
          const menu = top?.closest("[role=menu], [data-part=picker]") ?? null;
          if (menu === null || menu.contains(field)) return true;
          unjudged.push(selector);
          return false;
        }),
      }))
      .filter((rule) => rule.nodes.length > 0)
      .map((rule) => ({
        ...rule,
        id: `${rule.id} (could not decide: ${rule.nodes[0]?.any[0]?.data?.messageKey ?? "no reason"})`,
      }));
    const findings = [...result.violations, ...undecided].map((rule) => ({
      id: rule.id,
      targets: rule.nodes.map((node) => node.target.join(" ")),
    }));
    return { findings, unjudged };
  }, found);
}

/** Every fault of the measured pass on the page as it is now, plus its parts for mirror checks. */
export async function measureWithParts(
  page: Page,
): Promise<{ readonly faults: string[]; readonly parts: readonly Part[] }> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const [runs, rtl, open, found, forms, clip, lines, startCut, far, fields, iconList, axe] =
    await Promise.all([
      page.evaluate(textRuns),
      page.evaluate(() => document.documentElement.dir === "rtl"),
      page.evaluate(popupsAndPage),
      page.evaluate(structure),
      page.evaluate(fieldNames),
      page.evaluate(clipped),
      page.evaluate(hiddenLines),
      page.evaluate(cutAtStart),
      page.evaluate(farFromStart),
      page.evaluate(fieldFaults),
      page.evaluate(icons),
      axeFindings(page),
    ]);
  const unjudged = axe.unjudged.length === 0 ? [] : await page.evaluate(textColours, axe.unjudged);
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
      ...structureFaults({ ...found, forms }),
      ...fields,
      ...clip.map((name) => `Cut off or scrolls sideways: ${name}`),
      ...lines.map((name) => `Hides a line of its words: ${name}`),
      ...startCut.map((name) => `Cut at its beginning: ${name}`),
      ...far.map((name) => `Starts at the far edge: ${name}`),
      ...iconFaults(iconList, rtl),
      ...popupFaults(open.popups, open.page),
      ...axe.findings.map((rule) => `axe ${rule.id}: ${rule.targets.join(", ")}`),
      ...unjudgedFaults(unjudged),
    ],
  };
}

/** Every fault of the measured pass on the page as it is now, apart from mirroring. */
export const measure = (page: Page): Promise<string[]> =>
  measureWithParts(page).then((measured) => measured.faults);

/** Collects every console error and failed request of the page from now on. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`Console error: ${message.text()}`);
  });
  page.on("requestfailed", (request) => problems.push(`Request failed: ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
  });
  return problems;
}
