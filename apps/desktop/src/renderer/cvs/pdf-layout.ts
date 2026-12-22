// Where the PDF viewer lays its pages, as T3 Code's pdfLayout.ts does: one column, a gap before,
// between and after the pages, each as wide as the view or as the zoom makes it.
export const PDF_PAGE_GAP = 16;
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

/** The next zoom in `direction`, within the limits, which Fit width alone can pass. */
export function stepPdfZoom(scale: number, direction: 1 | -1): number {
  return Math.min(PDF_MAX_ZOOM, Math.max(PDF_MIN_ZOOM, scale + direction * PDF_ZOOM_STEP));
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

/** The page the view is on: the first whose end lies below its top, or the last one. */
export function currentPdfPage(offsets: readonly number[], pageCount: number, scrollTop: number) {
  for (let index = 0; index < pageCount; index++)
    if ((offsets[index + 1] ?? 0) > scrollTop + PDF_PAGE_GAP + 1) return index;
  return Math.max(0, pageCount - 1);
}

/** Where the view scrolls to show page `index` at its top. */
export function pdfPageScrollTop(offsets: readonly number[], index: number): number {
  return Math.max(0, (offsets[index] ?? PDF_PAGE_GAP) - PDF_PAGE_GAP);
}

/** The pages to draw: those within a view above the one in view and two views below it. */
export function visiblePdfPages(
  ratios: readonly number[],
  offsets: readonly number[],
  scrollTop: number,
  viewHeight: number,
) {
  return ratios.flatMap((ratio, index) =>
    (offsets[index + 1] ?? 0) >= scrollTop - viewHeight &&
    (offsets[index] ?? 0) <= scrollTop + viewHeight * 3
      ? [{ index, ratio }]
      : [],
  );
}

/** Where the place `from.top`, taken with pages `from.width` wide, lies once they are `width` wide. */
export function pdfResizedScrollTop(
  ratios: readonly number[],
  from: { readonly top: number; readonly width: number },
  width: number,
) {
  const before = pdfPageOffsets(ratios, from.width);
  const page = currentPdfPage(before, ratios.length, from.top);
  // A screen can round a page's top down, which leaves the view a part of a pixel above it.
  const down = Math.max(0, from.top - pdfPageScrollTop(before, page));
  const after = pdfPageOffsets(ratios, width);
  // The place stays on its page, which may be shorter than it was if the width shrank.
  const height = width * (ratios[page] ?? 0);
  return (
    pdfPageScrollTop(after, page) + Math.min((down * width) / from.width, Math.max(0, height - 1))
  );
}
