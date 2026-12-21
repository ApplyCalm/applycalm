// The page a CV is printed from (ARCHITECTURE §7, step 4): one column, text a reader can select,
// in the CV's own language and direction. Its words, headings and dates come from the caller.
import { lineDirection } from "./line-direction.ts";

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

// Black ink, and one named grey for the lighter lines. Opacity would put those lines in a group of
// their own, which PDF readers and application systems read after the rest of the page. A job's
// dates follow its organisation, since a column of dates at the far edge is read apart from them.
const STYLE = `
@page { size: A4; margin: 16mm 18mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif; font-size: 10pt; line-height: 1.45; color: black; }
h1 { font-size: 18pt; font-weight: 500; line-height: 1.2; }
.title { font-size: 11pt; color: dimgray; }
.contact, .skills { display: flex; flex-wrap: wrap; gap: 0 10pt; list-style: none; font-size: 9pt; color: dimgray; margin-top: 4pt; }
.summary { margin-top: 10pt; }
section { margin-top: 14pt; }
h2 { font-size: 10.5pt; font-weight: 500; padding-bottom: 2pt; border-bottom: 0.5pt solid black; }
.entry { margin-top: 7pt; break-inside: avoid; }
.head { display: flex; flex-wrap: wrap; gap: 0 8pt; align-items: baseline; }
.role { font-weight: 500; }
.org { color: dimgray; }
.dates { color: dimgray; font-size: 9pt; white-space: nowrap; }
ul.bullets { padding-inline-start: 12pt; margin-top: 2pt; }
.skills { color: black; font-size: 10pt; margin-top: 4pt; }
`;

const strong = /[A-Za-z\u00C0-\u024F]|([\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF])/;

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
    `<head><meta charset="utf-8"><title>${text(cv.name)}</title><style>${faces}\n${STYLE}</style></head>`,
    "<body>",
    `<header><h1>${line(cv.name)}</h1><p class="title">${line(cv.title)}</p>${listOf("contact", cv.contact, contactLine)}</header>`,
    summary,
    cv.sections.map((section) => sectionHtml(section, line)).join(""),
    skills,
    "</body></html>",
  ].join("\n");
}
