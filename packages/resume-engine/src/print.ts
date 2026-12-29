// The page a CV is printed from (ARCHITECTURE §7, step 4): one column, text a reader can select,
// in the CV's own language and direction. Its words, headings and dates come from the caller.
import { lineDirection } from "./line-direction.ts";
import { looksOf } from "./print-looks.ts";
import type { CvTemplate } from "./templates.ts";

export interface PrintableEntry {
  readonly title: string;
  readonly org: string;
  /** The entry's dates, already written in the CV's language. */
  readonly dates: string;
  readonly bullets: readonly string[];
}

export interface PrintableSection {
  readonly heading: string;
  readonly entries: readonly PrintableEntry[];
}

export interface PrintableCv {
  readonly template: CvTemplate;
  readonly language: string;
  readonly direction: "ltr" | "rtl";
  readonly name: string;
  /** The line under the person's name. */
  readonly title: string;
  readonly contact: readonly string[];
  readonly summary: string;
  readonly skillsHeading: string;
  readonly skills: readonly string[];
  readonly sections: readonly PrintableSection[];
}

/** A font the page embeds, so printing reads no file and no address. */
export interface FontFile {
  readonly family: string;
  readonly weight: number;
  /** A data address holding the font. */
  readonly source: string;
  /** The code points the face is for, as CSS writes them, when it holds only some. */
  readonly unicodeRange?: string;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const text = (value: string): string => value.replace(/[&<>"']/g, (mark) => ESCAPES[mark] ?? "");

const RANGE = /^U\+[0-9A-F]{1,6}(?:-[0-9A-F]{1,6})?(?:,U\+[0-9A-F]{1,6}(?:-[0-9A-F]{1,6})?)*$/;

/** The face's range of characters, as CSS writes it, or nothing for a face of every character. */
function rangeOf(font: FontFile): string {
  if (font.unicodeRange === undefined) return "";
  if (!RANGE.test(font.unicodeRange))
    throw new Error(`The font ${font.family} ${font.weight} has no range of characters CSS reads`);
  return ` unicode-range: ${font.unicodeRange};`;
}

function fontFace(font: FontFile): string {
  if (!/^data:font\/woff2;base64,[A-Za-z0-9+/=]+$/.test(font.source))
    throw new Error(`The font ${font.family} ${font.weight} is not a data address`);
  return `@font-face { font-family: "${text(font.family)}"; font-weight: ${font.weight}; src: url("${font.source}") format("woff2");${rangeOf(font)} }`;
}

const strong = /[A-Za-z\u00C0-\u024F]|((?=\p{L})[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF])/u;

/** The direction of a line's first letter, or left to right for one with none, such as a phone. */
export const directionOf = (line: string): "ltr" | "rtl" =>
  strong.exec(line)?.[1] ? "rtl" : "ltr";

/** A contact line in the direction of its first letter, so a phone number reads left to right. */
const contactLine = (line: string) => `<bdi dir="${directionOf(line)}">${text(line)}</bdi>`;

/**
 * A line of the CV, in its own direction where that is not its sheet's, as the CV card shows it, so
 * an English line in an Arabic CV ends with its full stop (Next 345).
 */
function lineOn(sheet: "ltr" | "rtl"): (line: string) => string {
  return (line) => {
    const own = lineDirection(line, sheet);
    return own === sheet ? text(line) : `<bdi dir="${own}">${text(line)}</bdi>`;
  };
}

function listOf(className: string, items: readonly string[], line: (item: string) => string) {
  if (items.length === 0) return "";
  return `<ul class="${className}">${items.map((item) => `<li>${line(item)}</li>`).join("")}</ul>`;
}

// The longest word of a name that fits a line of every template, whatever its letters.
const SURE_TO_FIT = 20;

/**
 * A name's line with each hyphenated word kept whole while a line can hold it, since a reader takes
 * its halves for two. A box of its own breaks a word too long for the line, but it stands apart in
 * a line of two directions, so a word that is sure to fit gets none.
 */
const wholeWords = (html: string) =>
  html.replace(/[^\s<>]+/g, (word) => {
    if (!word.slice(1, -1).includes("-")) return word;
    const letters = word.replace(/&#?\w+;/g, "'").length;
    return `<span class="${letters > SURE_TO_FIT ? "roomy" : "whole"}">${word}</span>`;
  });

// Each part of the head is a flex item, which lays out as a line of its own.
function entryHtml(entry: PrintableEntry, line: (item: string) => string): string {
  return `<div class="entry"><div class="head"><span class="role">${line(entry.title)}</span><span class="org">${line(entry.org)}</span><span class="dates">${line(entry.dates)}</span></div>${listOf("bullets", entry.bullets, line)}</div>`;
}

function sectionHtml(section: PrintableSection, line: (item: string) => string): string {
  const entries = section.entries.map((entry) => entryHtml(entry, line)).join("");
  return `<section><h2>${text(section.heading)}</h2>${entries}</section>`;
}

/** The whole page, its fonts inside it, ready for Chromium to print. */
export function cvHtml(cv: PrintableCv, fonts: readonly FontFile[]): string {
  const faces = fonts.map(fontFace).join("\n");
  const line = lineOn(cv.direction);
  const summary = cv.summary === "" ? "" : `<p class="summary">${line(cv.summary)}</p>`;
  const skills =
    cv.skills.length === 0
      ? ""
      : `<section><h2>${text(cv.skillsHeading)}</h2>${listOf("skills", cv.skills, line)}</section>`;
  return [
    "<!doctype html>",
    `<html lang="${text(cv.language)}" dir="${cv.direction}">`,
    `<head><meta charset="utf-8"><title>${text(cv.name)}</title><style>${faces}\n${looksOf(cv.template)}</style></head>`,
    "<body>",
    `<header><h1>${wholeWords(line(cv.name))}</h1><p class="title">${line(cv.title)}</p>${listOf("contact", cv.contact, contactLine)}</header>`,
    summary,
    cv.sections.map((section) => sectionHtml(section, line)).join(""),
    skills,
    "</body></html>",
  ].join("\n");
}
