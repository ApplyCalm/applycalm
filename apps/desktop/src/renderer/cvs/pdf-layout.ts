// Where the PDF viewer lays its pages, as T3 Code's pdfLayout.ts does: one column, a gap before,
// between and after the pages, each as wide as the view or as the zoom makes it.
const PDF_PAGE_GAP = 16;
export const PDF_MIN_ZOOM = 0.25;
export const PDF_MAX_ZOOM = 3;
const PDF_ZOOM_STEP = 0.25;

/** The scale a page is drawn at, and its width: the view's less a gap each side for Fit width. */
export function pdfPageWidth(viewWidth: number, pageWidth: number, zoom: number | null) {
  const fitWidth = Math.max(1, viewWidth - 2 * PDF_PAGE_GAP);
  return {
    scale: zoom ?? fitWidth / pageWidth,
    width: zoom === null ? fitWidth : pageWidth * zoom,
  };
}

/** The next zoom in `direction`, within the limits. */
export function stepPdfZoom(scale: number, direction: 1 | -1): number {
  return direction > 0
    ? Math.min(PDF_MAX_ZOOM, scale + PDF_ZOOM_STEP)
    : Math.max(PDF_MIN_ZOOM, scale - PDF_ZOOM_STEP);
}

/** The top of each page, then the end of the last one. A ratio is a page's height over its width. */
export function pdfPageOffsets(ratios: readonly number[], width: number): number[] {
  const offsets = [PDF_PAGE_GAP];
  let end = PDF_PAGE_GAP;
  for (const ratio of ratios) {
    end += width * ratio + PDF_PAGE_GAP;
    offsets.push(end);
  }
  return offsets;
}

/** The page the view is on: the first whose end lies below its top. */
export function currentPdfPage(offsets: readonly number[], pageCount: number, scrollTop: number) {
  for (let index = 0; index < pageCount; index++)
    if ((offsets[index + 1] ?? 0) > scrollTop + PDF_PAGE_GAP + 1) return index;
  return 0;
}

/** Where the view scrolls to show page `index` at its top. */
export function pdfPageScrollTop(offsets: readonly number[], index: number): number {
  return Math.max(0, (offsets[index] ?? PDF_PAGE_GAP) - PDF_PAGE_GAP);
}

/** Where the view is: the page at its top, and how far down that page, in CSS pixels. */
export interface PdfAnchor {
  readonly page: number;
  readonly at: number;
}

/** The place in view, so a zoom can keep it there, as T3 Code's viewer does. */
export function pdfZoomAnchor(offsets: readonly number[], pageCount: number, scrollTop: number) {
  const page = currentPdfPage(offsets, pageCount, scrollTop);
  return { page, at: scrollTop - pdfPageScrollTop(offsets, page) };
}

/** Where the view scrolls to keep `anchor`, taken at `from` wide, once the pages are `to` wide. */
export function pdfAnchoredTop(
  offsets: readonly number[],
  anchor: PdfAnchor,
  from: number,
  to: number,
) {
  return pdfPageScrollTop(offsets, anchor.page) + (anchor.at * to) / from;
}
