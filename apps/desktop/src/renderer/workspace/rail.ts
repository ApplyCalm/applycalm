// The turn rail's own rules, as T3 Code's timelineMinimapItems.ts and MessagesTimeline.logic.ts:
// what it marks in a feed, where a mark lies on the rail, and which mark is in view or in hand.
import type { FeedItem, Local } from "../preview/model.ts";
import { ownWords } from "./quote.ts";

/** T3 Code shows no rail under two marks. */
export const FEWEST_MARKS = 2;
/** A press on a mark brings its entry this far under the feed's top, as T3 Code's. */
export const UNDER_TOP = 24;
// Strips are 2 px tall, and centres 4 px apart or closer draw as one bar.
const STRIPS_APART = 5;

/**
 * Whether the rail marks an entry of each kind. T3 Code marks the person's messages. A job's feed
 * often holds one, and the person's other turns are the cards they answer (Questions 68).
 */
const MARKS = {
  person: true,
  site: true,
  fit: true,
  cv: true,
  question: true,
  approval: true,
  ready: true,
  held: true,
  provider: true,
  pack: true,
  emailDraft: true,
  run: false,
  agent: false,
  closed: false,
  signIn: false,
  hidden: false,
  helper: false,
  tookOver: false,
  cleared: false,
  forked: false,
  copyMade: false,
  download: false,
  missingFile: false,
  ended: false,
  applied: false,
  maybeSent: false,
  lookedAt: false,
  toolProblem: false,
  followUpPlan: false,
  followTip: false,
  suggested: false,
} as const satisfies Record<FeedItem["kind"], boolean>;

type Kind = keyof typeof MARKS;
export type MarkedKind = { [K in Kind]: (typeof MARKS)[K] extends true ? K : never }[Kind];
type Marked = Extract<FeedItem, { readonly kind: MarkedKind }>;

const isMarked = (item: FeedItem): item is Marked => MARKS[item.kind];

/** A place the rail marks: a message of the person, or a card that asks them something. */
export interface RailMark {
  /** The entry's place in the feed. */
  readonly index: number;
  readonly item: Marked;
  /** The person's words, or the words the card asks about. */
  readonly words?: string;
  /** The agent's last words before the next mark. */
  readonly reply?: Local;
}

function wordsOf(item: Marked): string | undefined {
  if (item.kind === "person") return ownWords(item.text);
  if (item.kind === "question") return item.question;
  if (item.kind === "site") return item.address;
  if (item.kind === "emailDraft") return item.subject;
  return undefined;
}

/** The feed's marks, first to last. */
export function marksOf(feed: readonly FeedItem[]): RailMark[] {
  const marks: RailMark[] = [];
  for (const [index, item] of feed.entries()) {
    const last = marks.at(-1);
    if (isMarked(item)) {
      const words = wordsOf(item);
      marks.push({ index, item, ...(words === undefined ? {} : { words }) });
    } else if (item.kind === "agent" && last !== undefined) {
      marks[marks.length - 1] = { ...last, reply: item.text };
    }
  }
  return marks;
}

/** How far down the rail the mark at `index` of `count` lies, in hundredths. */
export function topPercent(index: number, count: number): number {
  if (count <= 1) return 0;
  return (Math.max(0, Math.min(index, count - 1)) / (count - 1)) * 100;
}

/** The strips a rail of this height has room for. Past that, neighbouring marks share one. */
export function stripCount(marks: number, railHeight: number): number {
  if (railHeight <= 0) return marks;
  return Math.min(marks, Math.max(2, Math.floor(railHeight / STRIPS_APART) + 1));
}

/** The strip nearest a mark's own place on the rail. */
export function stripOf(mark: number, marks: number, strips: number): number {
  if (strips >= marks) return mark;
  return Math.round((mark / (marks - 1)) * (strips - 1));
}

/** A strip as drawn: the first entry it stands for, and whether any of its marks is lit. */
export interface Strip {
  readonly entry: number;
  readonly lit: boolean;
}

/** The rail's strips, of which a short rail has fewer than marks. */
export function stripsOf(
  marks: readonly RailMark[],
  shining: readonly boolean[],
  count: number,
): Strip[] {
  const strips: Strip[] = [];
  for (const [index, mark] of marks.entries()) {
    const at = stripOf(index, marks.length, count);
    const had = strips[at];
    strips[at] = {
      entry: had?.entry ?? mark.index,
      lit: had?.lit === true || shining[index] === true,
    };
  }
  return strips;
}

/** The mark a key moves to from `active`, of marks up to `last`. Other keys move to none. */
export function keyTo(key: string, active: number, last: number): number | undefined {
  if (key === "ArrowDown") return Math.min(last, active + 1);
  if (key === "ArrowUp") return Math.max(0, active - 1);
  if (key === "Home") return 0;
  if (key === "End") return last;
  return undefined;
}

/** The marks Previous turn and Next turn go to, by their place among `count` marks. */
export function stepsFrom(
  seen: { readonly current: number | undefined; readonly atEnd: boolean },
  count: number,
): { readonly before: number | undefined; readonly after: number | undefined } {
  // With every mark under the view none is in hand, and the first one comes next.
  const next = seen.current === undefined ? 0 : seen.current + 1;
  return {
    before: seen.current === undefined || seen.current === 0 ? undefined : seen.current - 1,
    after: seen.atEnd || next >= count ? undefined : next,
  };
}

interface Span {
  readonly top: number;
  readonly height: number;
}

/** The mark nearest the pointer's height on the rail. */
export function markAt(pointerY: number, rail: Span, marks: number): number | undefined {
  if (marks <= 0 || rail.height <= 0) return undefined;
  const along = Math.max(0, Math.min(1, (pointerY - rail.top) / rail.height));
  return Math.round(along * (marks - 1));
}

interface View {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Which marks are lit, from the top of each mark's entry. A turn runs from its entry to the next
 * mark's, so a long run keeps its mark lit.
 */
export function lit(tops: readonly number[], view: View): boolean[] {
  return tops.map((top, index) => {
    const next = tops[index + 1];
    return top < view.bottom && (next === undefined || next > view.top);
  });
}

/** The mark in hand: the first whose entry is in view, or else the turn being read. */
export function currentOf(entries: readonly View[], view: View): number | undefined {
  const next = entries.findIndex((entry) => entry.bottom > view.top);
  if (next === -1) return entries.length === 0 ? undefined : entries.length - 1;
  const entry = entries[next];
  if (entry !== undefined && entry.top < view.bottom) return next;
  return next === 0 ? undefined : next - 1;
}
