// How each template looks as a DOCX, as print-looks.ts gives it for the page. Sizes are in half
// points and spaces in twentieths of a point, as Word writes them. The margins are Word's own.
import type { CvTemplate } from "./templates.ts";

export interface DocxLook {
  readonly text: number;
  /** The height of a line, where 240 is the font's own. */
  readonly line: number;
  readonly name: number;
  readonly heading: number;
  /** The colour of the name and the headings, or the text's own when undefined. */
  readonly colour?: string;
  /** The line at a heading: the side it is on, its width in eighths of a point and its colour. */
  readonly rule: {
    readonly side: "top" | "bottom";
    readonly width: number;
    readonly space: number;
    readonly colour: string;
  };
  /** The spaces above a heading, a job and the summary, and under a heading. */
  readonly above: { readonly heading: number; readonly entry: number; readonly summary: number };
  readonly underHeading: number;
}

const TEAL = "008080";

export const DOCX_LOOKS: Record<CvTemplate, DocxLook> = {
  "clean-classic": {
    text: 20,
    line: 276,
    name: 36,
    heading: 21,
    rule: { side: "bottom", width: 4, space: 1, colour: "000000" },
    above: { heading: 280, entry: 140, summary: 200 },
    underHeading: 80,
  },
  compact: {
    text: 18,
    line: 252,
    name: 30,
    heading: 19,
    rule: { side: "bottom", width: 4, space: 1, colour: "A9A9A9" },
    above: { heading: 160, entry: 80, summary: 120 },
    underHeading: 40,
  },
  modern: {
    text: 20,
    line: 276,
    name: 44,
    heading: 24,
    colour: TEAL,
    rule: { side: "top", width: 12, space: 5, colour: TEAL },
    above: { heading: 360, entry: 160, summary: 240 },
    underHeading: 40,
  },
};
