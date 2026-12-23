// How each template looks on the printed page (ARCHITECTURE §7, step 4). The words, their order and
// the page's elements are the same in every one, so an application system reads each alike.
import type { CvTemplate } from "./templates.ts";

// Black ink, and one named grey for the lighter lines. Opacity would put those lines in a group of
// their own, which PDF readers and application systems read after the rest of the page. A job's
// dates follow its organisation, since a column of dates at the far edge is read apart from them.
const CLASSIC = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif; font-size: 10pt; line-height: 1.45; color: black; }
h1 { font-size: 18pt; font-weight: 500; line-height: 1.2; overflow-wrap: anywhere; }
.whole { white-space: nowrap; }
.roomy { display: inline-block; }
.title { font-size: 11pt; color: dimgray; }
.contact, .skills { display: flex; flex-wrap: wrap; gap: 0 10pt; list-style: none; font-size: 9pt; color: dimgray; margin-top: 4pt; }
.summary { margin-top: 10pt; }
section { margin-top: 14pt; }
h2 { font-size: 10.5pt; font-weight: 500; padding-bottom: 2pt; border-bottom: 0.5pt solid black; break-after: avoid; }
.entry { margin-top: 7pt; break-inside: avoid; }
.head { display: flex; flex-wrap: wrap; gap: 0 8pt; align-items: baseline; }
.role { font-weight: 500; }
.org { color: dimgray; }
.dates { color: dimgray; font-size: 9pt; white-space: nowrap; }
ul.bullets { padding-inline-start: 12pt; margin-top: 2pt; }
.skills { color: black; font-size: 10pt; margin-top: 4pt; }
`;

interface Look {
  /** The page's margins, above and below, then at the sides, as CSS writes them. */
  readonly margins: string;
  /** What it changes of Classic. */
  readonly changes: string;
}

const LOOKS: Record<CvTemplate, Look> = {
  "clean-classic": { margins: "16mm 18mm", changes: "" },
  // Smaller type, closer lines and narrower margins, so a long CV takes fewer pages.
  compact: {
    margins: "11mm 14mm",
    changes: `
body { font-size: 9pt; line-height: 1.3; }
h1 { font-size: 15pt; }
.title { font-size: 10pt; }
.contact { font-size: 8.5pt; margin-top: 2pt; }
.summary { margin-top: 6pt; }
section { margin-top: 8pt; }
h2 { font-size: 9.5pt; padding-bottom: 1pt; border-bottom-color: darkgray; }
.entry { margin-top: 4pt; }
.dates { font-size: 8.5pt; }
ul.bullets { margin-top: 1pt; }
.skills { font-size: 9pt; margin-top: 3pt; }
`,
  },
  // A large name, and each heading in one quiet colour under a rule of it.
  modern: {
    margins: "18mm 20mm",
    changes: `
h1 { font-size: 22pt; color: teal; }
.title { font-size: 12pt; }
.contact { margin-top: 6pt; }
.summary { margin-top: 12pt; }
section { margin-top: 16pt; }
h2 { font-size: 12pt; color: teal; padding: 5pt 0 0; border-top: 1.5pt solid teal; border-bottom: none; }
.entry { margin-top: 8pt; }
`,
  },
};

/** The page's margins in `template`, which its picture takes as padding. */
export const marginsOf = (template: CvTemplate): string => LOOKS[template].margins;

/** The style of a page printed in `template`. */
export const looksOf = (template: CvTemplate): string => {
  const { margins, changes } = LOOKS[template];
  return `\n@page { size: A4; margin: ${margins}; }${CLASSIC}${changes}`;
};
