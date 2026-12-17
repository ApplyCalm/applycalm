/** Where a mark's words lie now, or nothing when the page has changed under it. */
export function rectOf(mark: StaticRange | undefined): DOMRect | undefined {
  if (mark === undefined) return undefined;
  const { startContainer: from, endContainer: to } = mark;
  if (!(from instanceof Text) || !(to instanceof Text)) return undefined;
  if (mark.startOffset > from.length || mark.endOffset > to.length) return undefined;
  const range = new Range();
  range.setStart(from, mark.startOffset);
  range.setEnd(to, mark.endOffset);
  return range.getBoundingClientRect();
}

/** The address box of a site card, for example, scrolls separately from the feed. */
function* scrollers(mark: StaticRange, feed: Element) {
  for (
    let box = mark.startContainer.parentElement;
    box !== null && box !== feed;
    box = box.parentElement
  ) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) yield box;
  }
}

/** Keep the matches in page order even when an address lays text out past its box. */
export function positionInside(mark: StaticRange, rect: DOMRect, feed: Element) {
  let { top, bottom } = rect;
  for (const box of scrollers(mark, feed)) {
    const view = box.getBoundingClientRect();
    top = Math.min(view.bottom, Math.max(view.top, top));
    bottom = Math.min(view.bottom, Math.max(view.top, bottom));
  }
  return { top, bottom, clipped: top !== rect.top || bottom !== rect.bottom || top === bottom };
}

/** A step to a match can bring hidden words into view inside their own box. */
export function revealInside(mark: StaticRange, feed: Element): void {
  for (const box of scrollers(mark, feed)) {
    const rect = rectOf(mark);
    const view = box.getBoundingClientRect();
    if (rect !== undefined && (rect.top < view.top || rect.bottom > view.bottom))
      box.scrollTop += rect.top + rect.height / 2 - (view.top + view.height / 2);
  }
}
