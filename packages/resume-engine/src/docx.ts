// A CV as a DOCX, which stores the letters themselves in reading order, so every application
// system reads an Arabic or a Hindi CV as written (spikes/arabic-pdf). It holds the PDF's lines,
// in its order.
import { DOCX_LOOKS, type DocxLook } from "./docx-looks.ts";
import {
  BULLET_LIST,
  CONTENT_TYPES,
  coreProperties,
  DOCUMENT_RELS,
  documentXml,
  NUMBERING,
  PACKAGE_RELS,
  SETTINGS,
  stylesXml,
} from "./docx-parts.ts";
import { lineDirection, RIGHT_TO_LEFT } from "./line-direction.ts";
import { directionOf, type PrintableCv, type PrintableEntry } from "./print.ts";
import { zip } from "./zip.ts";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
// XML 1.0 allows no control character but tab, line feed and carriage return, nor U+FFFE and
// U+FFFF, and Word refuses a file with one. A stray one carries no meaning, so it is left out.
// oxlint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

const xml = (value: string): string =>
  value.replace(CONTROL, "").replace(/[&<>"']/g, (mark) => ESCAPES[mark] ?? "");

const GREY = "696969";
// The gap between parts of one line. A tab ends a segment in Unicode's bidi algorithm, so each
// part keeps its place in an Arabic line, where spaces would join a phone and an email into one.
const GAP = "\t";

interface Run {
  readonly text: string;
  readonly bold?: boolean;
  readonly grey?: boolean;
}

// A Latin phrase inside an Arabic or Hebrew line, such as "React Native": Word's w:rtl must not
// cover it.
const LATIN_PHRASE = /[A-Za-z\u00C0-\u024F](?:[\w\u00C0-\u024F .,'&+#/-]*[\w\u00C0-\u024F+#])?/g;

/** The text cut where it changes script, so each run has one direction. */
function byScript(text: string): string[] {
  if (!RIGHT_TO_LEFT.test(text)) return [text];
  const parts: string[] = [];
  let from = 0;
  for (const latin of text.matchAll(LATIN_PHRASE)) {
    if (latin.index > from) parts.push(text.slice(from, latin.index));
    parts.push(latin[0]);
    from = latin.index + latin[0].length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

const RIGHT_TO_LEFT_LETTER = new RegExp(`(?=\\p{L})${RIGHT_TO_LEFT.source}`, "u");

/** The direction of `part` of `line`: its first letter's, or for Arabic digits alone the line's. */
const isRightToLeft = (part: string, line: string): boolean =>
  directionOf(part) === "rtl" ||
  (!/\p{L}/u.test(part) && RIGHT_TO_LEFT.test(part) && RIGHT_TO_LEFT_LETTER.test(line));

/** The runs of one piece of text, each right to left when its first letter is written so. */
function runXml(run: Run): string {
  // Three spaces make the PDF's 8 pt gap. The tab after them, to a stop 1 mm on, ends the segment.
  if (run.text === GAP) return '<w:r><w:t xml:space="preserve">   </w:t><w:tab/></w:r>';
  return byScript(run.text)
    .map((text) => oneRun({ ...run, text }, isRightToLeft(text, run.text)))
    .join("");
}

function oneRun({ text, bold = false, grey = false }: Run, rightToLeft: boolean): string {
  const properties = [
    bold ? "<w:b/><w:bCs/>" : "",
    grey ? `<w:color w:val="${GREY}"/>` : "",
    rightToLeft ? "<w:rtl/>" : "",
  ].join("");
  const rPr = properties === "" ? "" : `<w:rPr>${properties}</w:rPr>`;
  return `<w:r>${rPr}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}

interface Paragraph {
  readonly runs: readonly Run[];
  readonly style?: "Title" | "Heading1" | "ListBullet";
  /** Space above, in twentieths of a point, as the PDF's margins give it. */
  readonly before?: number;
}

/**
 * The direction of a paragraph. One line of the other language takes its own, as on the PDF. A line
 * of parts keeps the sheet's, which orders them, and a bullet keeps its marker on the sheet's side.
 */
function runsOf({ runs, style }: Paragraph, sheet: PrintableCv["direction"]) {
  const [line, ...more] = runs;
  if (line === undefined || more.length > 0) return sheet;
  return style === undefined || style === "Title" ? lineDirection(line.text, sheet) : sheet;
}

function paragraphXml(cv: PrintableCv, paragraph: Paragraph): string {
  const { runs, style, before } = paragraph;
  const direction = runsOf(paragraph, cv.direction);
  const properties = [
    style === undefined ? "" : `<w:pStyle w:val="${style}"/>`,
    style === "ListBullet"
      ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${BULLET_LIST}"/></w:numPr>`
      : "",
    direction === "rtl" ? "<w:bidi/>" : "",
    before === undefined ? "" : `<w:spacing w:before="${before}"/>`,
    // The end of a line turned round is the sheet's start, where the other lines start.
    direction === cv.direction ? "" : '<w:jc w:val="end"/>',
  ].join("");
  const pPr = properties === "" ? "" : `<w:pPr>${properties}</w:pPr>`;
  return `<w:p>${pPr}${runs.map(runXml).join("")}</w:p>`;
}

/** Parts of one line, each its own run with a gap between, so each keeps its own direction. */
function apart(parts: readonly string[], look: Omit<Run, "text"> = {}): Run[] {
  return parts.flatMap((text, at) => [...(at === 0 ? [] : [{ text: GAP }]), { text, ...look }]);
}

function entryParagraphs(entry: PrintableEntry, { above }: DocxLook): Paragraph[] {
  return [
    {
      runs: [
        { text: entry.title, bold: true },
        { text: GAP },
        { text: entry.org, grey: true },
        { text: GAP },
        { text: entry.dates, grey: true },
      ],
      before: above.entry,
    },
    ...entry.bullets.map((bullet): Paragraph => ({
      runs: [{ text: bullet }],
      style: "ListBullet",
    })),
  ];
}

const heading = (text: string): Paragraph => ({ runs: [{ text }], style: "Heading1" });

function paragraphsOf(cv: PrintableCv, look: DocxLook): Paragraph[] {
  return [
    { runs: [{ text: cv.name }], style: "Title" },
    { runs: [{ text: cv.title, grey: true }] },
    ...(cv.contact.length === 0 ? [] : [{ runs: apart(cv.contact, { grey: true }) }]),
    ...(cv.summary === "" ? [] : [{ runs: [{ text: cv.summary }], before: look.above.summary }]),
    ...cv.sections.flatMap((section) => [
      heading(section.heading),
      ...section.entries.flatMap((entry) => entryParagraphs(entry, look)),
    ]),
    ...(cv.skills.length === 0 ? [] : [heading(cv.skillsHeading), { runs: apart(cv.skills) }]),
  ];
}

const bytes = (text: string) => new TextEncoder().encode(text);

/** The CV as a Word file, with Word's own styles for its title, headings and bullets. */
export function cvDocx(cv: PrintableCv): Uint8Array {
  const look = DOCX_LOOKS[cv.template];
  const body = paragraphsOf(cv, look)
    .map((paragraph) => paragraphXml(cv, paragraph))
    .join("");
  return zip([
    { name: "[Content_Types].xml", data: bytes(CONTENT_TYPES) },
    { name: "_rels/.rels", data: bytes(PACKAGE_RELS) },
    { name: "word/document.xml", data: bytes(documentXml(body)) },
    { name: "word/_rels/document.xml.rels", data: bytes(DOCUMENT_RELS) },
    { name: "word/styles.xml", data: bytes(stylesXml(look)) },
    { name: "word/numbering.xml", data: bytes(NUMBERING) },
    { name: "word/settings.xml", data: bytes(SETTINGS) },
    { name: "docProps/core.xml", data: bytes(coreProperties(xml(cv.name), xml(cv.language))) },
  ]);
}
