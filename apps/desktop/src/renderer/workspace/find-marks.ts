// Finds a phrase in the feed's shown words and marks each match, with the page in hand. Ported
// from T3 Code's threadFindHighlights.ts, threadFindPosition.ts and useThreadFindNavigation.ts
// (apps/web/src/components/chat). The feed here is one list, all of it in the page, so nothing
// is asked of a server and no row is waited for.
import { occurrencesOf, type Piece, placeIn, shownOf, stepIndex } from "./thread-find.ts";

/** The names of the two marks, which styles.css paints. */
const MARK = "applycalm-find";
const MARK_IN_HAND = "applycalm-find-in-hand";
/** On the feed while marks are painted, so their styles cost nothing while find is closed. */
const MARKED = "data-find-marks";
/** On a feed entry whose words find looks through. A run's steps are not, as in T3 Code. */
export const FIND_TEXT = "data-find-text";
/** On a long message while it is cut. Its words past the cut are in the page and not shown. */
export const FIND_FOLD = "data-find-fold";
/** What find sends a cut message to open it, by the name T3 Code's find sends its folds. */
export const FIND_OPENS = "beforematch";

// No phrase runs through a button, a field or an icon, and words only a screen reader gets could
// not be shown.
const LEFT_OUT = "button, input, textarea, select, svg, .sr-only, [data-find-ignore]";
// T3 Code's FIND_MATCH_VIEW_MARGIN: a match gone to stays this far from the feed's edges. It
// also clears the find bar, which lies over the feed's top.
const MARGIN = 96;

interface RunPiece extends Piece {
  readonly node: Text;
}

/** A stretch of shown words a phrase can match inside, with the text nodes that hold it. */
interface Run {
  readonly text: string;
  readonly pieces: readonly RunPiece[];
}

/** How the page draws an element: not at all, apart from the line it is in, its spaces kept. */
function drawnOf(element: Element) {
  const style = getComputedStyle(element);
  const { display } = style;
  const spaces = style.getPropertyValue("white-space-collapse");
  return {
    gone: display === "none",
    apart: !(display.startsWith("inline") || display === "contents") || element.matches("br"),
    keeps: spaces !== "" && spaces !== "collapse",
  };
}

/**
 * An entry's shown words as runs. A phrase can cross what the page draws in one line of text,
 * and nothing drawn apart from it: a block, a part of a row, an icon.
 */
function runsOf(entry: Element): Run[] {
  const runs: Run[] = [];
  let text = "";
  let pieces: RunPiece[] = [];
  const flush = (): void => {
    if (pieces.length > 0) runs.push({ text, pieces });
    text = "";
    pieces = [];
  };
  const add = (node: Text, keeps: boolean): void => {
    const shown = keeps
      ? { text: node.data, at: undefined }
      : shownOf(node.data, text === "" || text.endsWith(" "));
    if (shown.text === "") return;
    pieces.push({ node, start: text.length, end: text.length + shown.text.length, at: shown.at });
    text += shown.text;
  };
  const visit = (node: Node, keeps: boolean): void => {
    if (node instanceof Text) add(node, keeps);
    if (!(node instanceof Element)) return;
    if (node.matches(LEFT_OUT)) {
      flush();
      return;
    }
    const drawn = drawnOf(node);
    if (drawn.gone) return;
    if (drawn.apart) flush();
    for (const child of node.childNodes) visit(child, drawn.keeps);
    if (drawn.apart) flush();
  };
  visit(entry, false);
  flush();
  return runs;
}

/** Whether part of a text node shows. Words in the cut part of a line kept to one line do not. */
function partShows(node: Text, from: number, to: number): boolean {
  const cut = node.parentElement?.closest(".truncate");
  if (cut === null || cut === undefined) return true;
  const part = new Range();
  part.setStart(node, from);
  part.setEnd(node, to);
  const box = cut.getBoundingClientRect();
  const rect = part.getBoundingClientRect();
  return rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5;
}

/**
 * The mark of `length` characters at `offset` of a run, when they show. A mark keeps the place
 * it was made at and does not follow the page, so many of them cost a changing page nothing.
 */
function markOf(run: Run, offset: number, length: number): StaticRange | undefined {
  const place = placeIn(run.pieces, offset, length);
  const first = place === undefined ? undefined : run.pieces[place.first];
  const last = place === undefined ? undefined : run.pieces[place.last];
  if (place === undefined || first === undefined || last === undefined) return undefined;
  const whole =
    first.node === last.node
      ? partShows(first.node, place.from, place.to)
      : partShows(first.node, place.from, first.node.length) && partShows(last.node, 0, place.to);
  if (!whole) return undefined;
  return new StaticRange({
    startContainer: first.node,
    startOffset: place.from,
    endContainer: last.node,
    endOffset: place.to,
  });
}

function marksIn(entry: Element, query: string): StaticRange[] {
  const marks: StaticRange[] = [];
  for (const run of runsOf(entry)) {
    for (const offset of occurrencesOf(run.text, query)) {
      const mark = markOf(run, offset, query.length);
      if (mark !== undefined) marks.push(mark);
    }
  }
  return marks;
}

/** A match, known by its entry and its place among that entry's matches, as T3 Code knows one. */
interface Match {
  readonly item: number;
  readonly occurrence: number;
  readonly range: StaticRange;
}

function matchesIn(list: Element, query: string): Match[] {
  const matches: Match[] = [];
  if (query === "") return matches;
  for (const [item, entry] of [...list.children].entries()) {
    if (!entry.hasAttribute(FIND_TEXT)) continue;
    for (const [occurrence, range] of marksIn(entry, query).entries())
      matches.push({ item, occurrence, range });
  }
  return matches;
}

/** What find has found. */
export interface Found {
  /** The match in hand, counted from 1, and 0 with none. */
  readonly at: number;
  readonly of: number;
  /** What the person asked: a phrase or a step. Words that changed by themselves are neither. */
  readonly asked: "phrase" | "step" | "nothing";
}

export interface Finder {
  /** Looks for `query`, starting from what is in view. */
  readonly search: (query: string) => void;
  /** Goes to the next match, or with -1 to the one before, around either end. */
  readonly step: (by: 1 | -1) => void;
  readonly stop: () => void;
}

interface Finding {
  readonly feed: HTMLElement;
  readonly marks: Highlight;
  readonly inHand: Highlight;
  query: string;
  matches: readonly Match[];
  /** The match in hand, as an index of `matches`, and -1 with none. */
  at: number;
  /** The cut message asked to open. The match in hand is gone to once it has opened. */
  owed: Element | undefined;
}

/** Where a mark's words lie now, or nothing when the page has changed under it. */
function rectOf(mark: StaticRange | undefined): DOMRect | undefined {
  if (mark === undefined) return undefined;
  const { startContainer: from, endContainer: to } = mark;
  if (!(from instanceof Text) || !(to instanceof Text)) return undefined;
  if (mark.startOffset > from.length || mark.endOffset > to.length) return undefined;
  const range = new Range();
  range.setStart(from, mark.startOffset);
  range.setEnd(to, mark.endOffset);
  return range.getBoundingClientRect();
}

/** The cut message that hides a mark's words: its box ends above them (T3 Code's `foldsHiding`). */
function foldOver(mark: StaticRange, rect: DOMRect): Element | undefined {
  const fold = mark.startContainer.parentElement?.closest(`[${FIND_FOLD}]`);
  if (fold === null || fold === undefined) return undefined;
  return rect.bottom > fold.getBoundingClientRect().bottom ? fold : undefined;
}

/**
 * Where a match is for the eye: at its words, or at the foot of the cut message that hides them.
 * The page lays hidden words out under the cut, over the entries after it.
 */
function seenAt(mark: StaticRange | undefined): DOMRect | undefined {
  const rect = rectOf(mark);
  if (mark === undefined || rect === undefined) return rect;
  const fold = foldOver(mark, rect);
  if (fold === undefined) return rect;
  return new DOMRect(rect.x, fold.getBoundingClientRect().bottom, rect.width, 0);
}

/**
 * Where the match that was in hand lies in the matches found again: the one at the same place of
 * the page, and when that went, the nearest after it by entry.
 */
function placeOf(held: Match | undefined, matches: readonly Match[]): number {
  if (held === undefined || matches.length === 0) return matches.length === 0 ? -1 : 0;
  const { startContainer, startOffset } = held.range;
  const same = matches.findIndex(
    ({ range }) => range.startContainer === startContainer && range.startOffset === startOffset,
  );
  if (same !== -1) return same;
  const after = matches.findIndex(
    ({ item, occurrence }) =>
      item > held.item || (item === held.item && occurrence >= held.occurrence),
  );
  return after === -1 ? matches.length - 1 : after;
}

/** The first match at or after the top of what is in view, as T3 Code starts from the screen. */
function firstInView(finding: Finding): number {
  const { matches } = finding;
  const { top } = finding.feed.getBoundingClientRect();
  // The matches lie in the page's order, so the first one under the top is found by halving.
  let low = 0;
  let high = matches.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const rect = seenAt(matches[mid]?.range);
    if (rect !== undefined && rect.bottom > top) high = mid;
    else low = mid + 1;
  }
  if (low < matches.length) return low;
  return matches.length === 0 ? -1 : 0;
}

function paint(finding: Finding): void {
  finding.marks.clear();
  finding.inHand.clear();
  for (const [index, { range }] of finding.matches.entries())
    (index === finding.at ? finding.inHand : finding.marks).add(range);
  finding.feed.toggleAttribute(MARKED, finding.matches.length > 0);
}

/**
 * Scrolls each part between `mark` and the feed that the person scrolls on its own, as a long
 * address does, so the match shows in its middle, clear of its edges. A cut message hides its
 * words and is left alone.
 */
function revealInside(mark: StaticRange, feed: Element): void {
  for (
    let box = mark.startContainer.parentElement;
    box !== null && box !== feed;
    box = box.parentElement
  ) {
    const rect = rectOf(mark);
    const view = box.getBoundingClientRect();
    const scrolls = /auto|scroll/.test(getComputedStyle(box).overflowY);
    const out = rect !== undefined && (rect.top < view.top || rect.bottom > view.bottom);
    if (scrolls && out) box.scrollTop += rect.top + rect.height / 2 - (view.top + view.height / 2);
  }
}

/**
 * Brings the match in hand into view, clear of the feed's edges. A cut message that hides it
 * `opens` first: it opens a render later, and `settle` goes to the match then. Each call owes
 * only what it asked to open itself.
 */
function reveal(finding: Finding, opens: boolean): void {
  finding.owed = undefined;
  const mark = finding.matches[finding.at]?.range;
  const rect = rectOf(mark);
  if (mark === undefined || rect === undefined || rect.height === 0) return;
  const fold = opens ? foldOver(mark, rect) : undefined;
  if (fold !== undefined) {
    finding.owed = fold;
    fold.dispatchEvent(new Event(FIND_OPENS));
    return;
  }
  revealInside(mark, finding.feed);
  const inFeed = rectOf(mark) ?? rect;
  const view = finding.feed.getBoundingClientRect();
  const margin = Math.min(MARGIN, Math.max(0, (view.height - inFeed.height) / 2));
  const top = view.top + margin;
  const bottom = view.bottom - margin;
  if (inFeed.top < top) finding.feed.scrollTop += inFeed.top - top;
  else if (inFeed.bottom > bottom) finding.feed.scrollTop += inFeed.bottom - bottom;
}

/**
 * Goes to the match in hand once the message asked to open has opened. Another change of the
 * page that comes first leaves the move owed, as the words are still laid out under the cut.
 */
function settle(finding: Finding): void {
  if (finding.owed === undefined || finding.owed.hasAttribute(FIND_FOLD)) return;
  reveal(finding, false);
}

/** Whether a change of the page touched words find looks through, or the list of entries. */
function touchesWords(record: MutationRecord, list: Element): boolean {
  const { target } = record;
  if (target === list) return true;
  const element = target instanceof Element ? target : target.parentElement;
  return element !== null && element.closest(`[${FIND_TEXT}]`) !== null;
}

/** Calls `again` once in the next frame for any number of changes, until `stop`. */
function watch(feed: HTMLElement, list: Element, again: () => void): () => void {
  let frame: number | undefined;
  const later = (): void => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      again();
    });
  };
  const changes = new MutationObserver((records) => {
    if (records.some((record) => touchesWords(record, list))) later();
  });
  // A message that opens or is cut again changes no word, and which of its words show.
  changes.observe(list, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: [FIND_FOLD],
  });
  // A pane of another width wraps the words anew, and cuts a line kept to one line elsewhere.
  // A font that comes late does the same with no change of the feed's size.
  const sizes = new ResizeObserver(later);
  sizes.observe(feed);
  document.fonts.addEventListener("loadingdone", later);
  return () => {
    changes.disconnect();
    sizes.disconnect();
    document.fonts.removeEventListener("loadingdone", later);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}

/**
 * Find in the feed, as T3 Code's find in thread. Every match is marked and one is in hand. New
 * words in the feed are looked through as they come, and the match in hand stays the same one.
 */
export function findIn(feed: HTMLElement, onFound: (found: Found) => void): Finder {
  const list = feed.firstElementChild;
  const finding: Finding = {
    feed,
    marks: new Highlight(),
    inHand: new Highlight(),
    query: "",
    matches: [],
    at: -1,
    owed: undefined,
  };
  CSS.highlights.set(MARK, finding.marks);
  CSS.highlights.set(MARK_IN_HAND, finding.inHand);
  const found = (asked: Found["asked"]): void => {
    paint(finding);
    onFound({ at: finding.at + 1, of: finding.matches.length, asked });
  };
  const again = (): void => {
    // With no phrase nothing is marked, so a changing feed has nothing to count again.
    if (finding.query === "") return;
    const held = finding.matches[finding.at];
    finding.matches = list === null ? [] : matchesIn(list, finding.query);
    finding.at = placeOf(held, finding.matches);
    found("nothing");
    settle(finding);
  };
  const unwatch = list === null ? undefined : watch(feed, list, again);
  return {
    search: (query) => {
      finding.query = query.trim() === "" ? "" : query;
      finding.matches = list === null ? [] : matchesIn(list, finding.query);
      finding.at = firstInView(finding);
      found("phrase");
      reveal(finding, true);
    },
    step: (by) => {
      if (finding.matches.length === 0) return;
      finding.at = stepIndex(finding.at, finding.matches.length, by);
      found("step");
      reveal(finding, true);
    },
    stop: () => {
      unwatch?.();
      CSS.highlights.delete(MARK);
      CSS.highlights.delete(MARK_IN_HAND);
      feed.removeAttribute(MARKED);
    },
  };
}
