import type { SheetScale } from "../../shared/cv-sheet.ts";

// Half of an A4 page, which is 794 CSS pixels wide, fills a template's card.
const CORNER = 397;
const SMALLER: readonly SheetScale[] = [0.5, 1];

/**
 * The scale to draw a template's corner at for a card `width` of the screen's own pixels wide: the
 * smallest that fills it. Chromium then shrinks the picture to more than half its size, and skips
 * no row. It skips rows below half, and the lines of a CV are one row high.
 */
export const scaleFor = (width: number): SheetScale =>
  SMALLER.find((scale) => CORNER * scale >= width) ?? 2;
