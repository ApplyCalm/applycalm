// Finds a phrase in the feed's shown words and marks each match, with the page in hand. Ported
// from T3 Code's threadFindHighlights.ts, threadFindPosition.ts and useThreadFindNavigation.ts
// (apps/web/src/components/chat). The feed here is one list, all of it in the page, so nothing
// is asked of a server and no row is waited for.
import { occurrencesOf, type Piece, placeIn, stepIndex } from "./thread-find.ts";

/** The names of the two marks, which styles.css paints. */
const MARK = "applycalm-find";
const MARK_IN_HAND = "applycalm-find-in-hand";
/** On the feed while marks are painted, so their styles cost nothing while find is closed. */
const MARKED = "data-find-marks";
/** On a feed entry whose words find looks through. A run's steps are not, as in T3 Code. */
export const FIND_TEXT = "data-find-text";

// No phrase runs through a control, and words only a screen reader gets could not be shown.
const LEFT_OUT = "button, input, textarea, select, .sr-only, [data-find-ignore]";
const BLOCKS = new Set(
  "address article aside blockquote br dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table tbody td th thead tr ul".split(
    " ",
  ),
);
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

/** An entry's shown words as runs. A phrase can cross inline elements, and no block. */
function runsOf(entry: Element): Run[] {
  const runs: Run[] = [];
  let text = "";
  let pieces: RunPiece[] = [];
  const flush = (): void => {
    if (pieces.length > 0) runs.push({ text, pieces });
    text = "";
    pieces = [];
  };
  const visit = (node: Node): void => {
    if (node instanceof Text) {
      const start = text.length;
      text += node.data.replace(/\r?\n/g, " ");
      pieces.push({ node, start, end: text.length, value: node.data });
    }
    if (!(node instanceof Element) || node.matches("svg")) return;
    if (node.matches(LEFT_OUT)) {
      flush();
      return;
    }
    const block = BLOCKS.has(node.tagName.toLowerCase());
    if (block) flush();
    for (const child of node.childNodes) visit(child);
    if (block) flush();
  };
  visit(entry);
  flush();
  return runs;
}

function rangeOf(run: Run, offset: number, length: number): Range | undefined {
  const place = placeIn(run.pieces, offset, length);
  if (place === undefined) return undefined;
  const first = run.pieces[place.first];
  const last = run.pieces[place.last];
  if (first === undefined || last === undefined) return undefined;
  const range = new Range();
  range.setStart(first.node, place.from);
  range.setEnd(last.node, place.to);
  return range;
}

/** Whether a match shows. One in the part cut from a line that is kept to one line does not. */
function shows(range: Range): boolean {
  const cut = range.startContainer.parentElement?.closest(".truncate");
  if (cut === null || cut === undefined) return true;
  const box = cut.getBoundingClientRect();
  const rect = range.getBoundingClientRect();
  return rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5;
}

function rangesIn(entry: Element, query: string): Range[] {
  const ranges: Range[] = [];
  for (const run of runsOf(entry)) {
    for (const offset of occurrencesOf(run.text, query)) {
      const range = rangeOf(run, offset, query.length);
      if (range !== undefined && shows(range)) ranges.push(range);
    }
  }
  return ranges;
}

/** A match, known by its entry and its place among that entry's matches, as T3 Code knows one. */
interface Match {
  readonly item: number;
  readonly occurrence: number;
  readonly range: Range;
}

function matchesIn(list: Element, query: string): Match[] {
  const matches: Match[] = [];
  if (query === "") return matches;
  for (const [item, entry] of [...list.children].entries()) {
    if (!entry.hasAttribute(FIND_TEXT)) continue;
    for (const [occurrence, range] of rangesIn(entry, query).entries())
      matches.push({ item, occurrence, range });
  }
  return matches;
}

/** What find has found. */
export interface Found {
  /** The match in hand, counted from 1, and 0 with none. */
  readonly at: number;
  readonly of: number;
  /** The person asked, with a new phrase or a step. Words that changed by themselves did not. */
  readonly asked: boolean;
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
}

/** Where the match that was in hand lies in the matches found again, or the nearest after it. */
function placeOf(held: Match | undefined, matches: readonly Match[]): number {
  if (held === undefined || matches.length === 0) return matches.length === 0 ? -1 : 0;
  const after = matches.findIndex(
    ({ item, occurrence }) =>
      item > held.item || (item === held.item && occurrence >= held.occurrence),
  );
  return after === -1 ? matches.length - 1 : after;
}

/** The first match at or after the top of what is in view, as T3 Code starts from the screen. */
function firstInView(finding: Finding): number {
  const { top } = finding.feed.getBoundingClientRect();
  const first = finding.matches.findIndex(
    ({ range }) => range.getBoundingClientRect().bottom > top,
  );
  if (first !== -1) return first;
  return finding.matches.length === 0 ? -1 : 0;
}

function paint(finding: Finding): void {
  finding.marks.clear();
  finding.inHand.clear();
  for (const [index, { range }] of finding.matches.entries())
    (index === finding.at ? finding.inHand : finding.marks).add(range);
  finding.feed.toggleAttribute(MARKED, finding.matches.length > 0);
}

/** Brings the match in hand into view, clear of the feed's edges. */
function reveal(finding: Finding): void {
  const range = finding.matches[finding.at]?.range;
  if (range === undefined) return;
  const view = finding.feed.getBoundingClientRect();
  const rect = range.getBoundingClientRect();
  if (rect.height === 0) return;
  const margin = Math.min(MARGIN, Math.max(0, (view.height - rect.height) / 2));
  const top = view.top + margin;
  const bottom = view.bottom - margin;
  if (rect.top < top) finding.feed.scrollTop += rect.top - top;
  else if (rect.bottom > bottom) finding.feed.scrollTop += rect.bottom - bottom;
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
  changes.observe(list, { subtree: true, childList: true, characterData: true });
  // A pane of another width wraps the words anew, and cuts a line kept to one line elsewhere.
  const sizes = new ResizeObserver(later);
  sizes.observe(feed);
  return () => {
    changes.disconnect();
    sizes.disconnect();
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
  };
  CSS.highlights.set(MARK, finding.marks);
  CSS.highlights.set(MARK_IN_HAND, finding.inHand);
  const found = (asked: boolean): void => {
    paint(finding);
    onFound({ at: finding.at + 1, of: finding.matches.length, asked });
  };
  const again = (): void => {
    const held = finding.matches[finding.at];
    finding.matches = list === null ? [] : matchesIn(list, finding.query);
    finding.at = placeOf(held, finding.matches);
    found(false);
  };
  const unwatch = list === null ? undefined : watch(feed, list, again);
  return {
    search: (query) => {
      finding.query = query.trim() === "" ? "" : query;
      finding.matches = list === null ? [] : matchesIn(list, finding.query);
      finding.at = firstInView(finding);
      found(true);
      reveal(finding);
    },
    step: (by) => {
      if (finding.matches.length === 0) return;
      finding.at = stepIndex(finding.at, finding.matches.length, by);
      found(true);
      reveal(finding);
    },
    stop: () => {
      unwatch?.();
      CSS.highlights.delete(MARK);
      CSS.highlights.delete(MARK_IN_HAND);
      feed.removeAttribute(MARKED);
    },
  };
}
