// The words a read shows before a field, which say what it asks when its own name does not, and those
// over a list that shows its answer there (ARCHITECTURE §4.4). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { isAnyPart, lessEnd, onlyHow } from "./answer-words.ts";
import type { ElementLine } from "./elements.ts";
import { isBirthDate } from "./guard/birth-date.ts";
import { withCyrillicI } from "./guard/cyrillic-i.ts";
import { holdsOdd, isPersonsField } from "./guard/odd.ts";
import { depthOf, wordsIn } from "./read-line.ts";

// The roles of a field that asks for a value, and of a choice, whose name is an answer.
export const ASKS = new Set([
  "combobox",
  "listbox",
  "searchbox",
  "slider",
  "spinbutton",
  "textbox",
]);
export const ANSWERS = new Set(["checkbox", "option", "radio", "switch"]);
// Words that say only how to answer, as "Type your response" and "Select..." do.
const HOW =
  /^(?:(?:please )?(?:select|choose|pick)(?: (?:one|an? (?:option|answer)))?|(?:please )?(?:type|enter|write)(?: (?:your|an) (?:response|answer))?(?: here)?|your (?:response|answer)|required|optional|مطلوب|اختياري|[اإ]جابتك|(?:اكتب|[اأ]دخل)(?: [اإ]جابتك)?(?: هنا)?|اختر(?: خيارا)?|(?:يرجى|الرجاء) الاختيار)$/i;

/** `text` without the marks a page puts at a required question, or Arabic vowel marks. */
export const unmarked = (text: string) => text.replaceAll(/\p{Mn}|[*✱ـ]/gu, "").trim();

/** Whether `words` are all in brackets, as "(city, country)" under a question tells how to answer. */
export const bracketed = (words: string) => /^\([^()]*\)$/.test(unmarked(words));

/** Whether `words` say only how to answer. Words with an odd character stay, for the guard to see. */
export const tellsHow = (words: string) =>
  !holdsOdd(words) && (HOW.test(lessEnd(unmarked(words), /[.…]/)) || onlyHow(words));

/**
 * Whether what `written` says asks for nothing: a mark, a part of an answer, as "DD/MM/YYYY", or how
 * to answer. A Latin "i" in a Cyrillic word reads as its own letter, as the guard reads it.
 */
export function asksNothing(written: string): boolean {
  const words = withCyrillicI(written);
  if (holdsOdd(words)) return false;
  // A vowel some scripts write as a mark of its own stands inside a word of theirs.
  const parts = unmarked(words).match(/[\p{L}\p{N}\p{M}\p{Cf}]+/gu) ?? [];
  return bracketed(words) || tellsHow(words) || parts.every(isAnyPart);
}

/**
 * The refs of the buttons that open a list, which no line of a read shows, each with whether the
 * page names it by more than what it holds, as that may be the answer it shows, or with the words of
 * its name that are not the answer.
 */
export type ListButtons = ReadonlyMap<string, boolean | string>;

/** The lines of a read, the element each shows, by its place, and its buttons that open a list. */
export interface Read {
  readonly lines: readonly string[];
  readonly seenAt: ReadonlyMap<number, ElementLine>;
  readonly lists: ListButtons;
}

/** Whether `element` asks for a value, as a field and a button that opens a list do. */
export const asksIn = ({ lists }: Read, element: ElementLine | undefined): boolean =>
  ASKS.has(element?.seen.role ?? "") || lists.has(element?.ref ?? "");

/** Whether the name of `field` does not say what it asks. */
export const namelessIn = ({ lists }: Read, { ref = "", seen }: ElementLine): boolean =>
  asksNothing(seen.name) || lists.get(ref) === false;

/** The depth of the outermost line on the way from the field to the next one, or -1 with none. */
function reachOf(read: Read, { index, depth }: ElementLine): number {
  const { lines, seenAt } = read;
  let reach = Number.POSITIVE_INFINITY;
  for (let at = index + 1; at < lines.length; at += 1) {
    const here = depthOf(lines[at]);
    // The lines right under the field are its own.
    if (here === -1 || (here > depth && reach === Number.POSITIVE_INFINITY)) continue;
    reach = Math.min(reach, here);
    if (asksIn(read, seenAt.get(at))) return reach;
  }
  return -1;
}

/** What a field asks, by the words beside it or its name, and the groups around it. */
export interface Asked {
  readonly words: string;
  readonly groups: readonly string[];
  /** The depth of those words, for a field its own name does not tell of. */
  readonly depth?: number;
}

/** What the field before asks, unless a group with a name of its own starts after it. */
export function inherited(before: Asked | undefined, groups: readonly string[]): string {
  if (before === undefined) return "";
  const starts = groups.some((name) => !asksNothing(name) && !before.groups.includes(name));
  return starts ? "" : before.words;
}

export interface Said {
  /** The words before a field, up to the field before it, in the nearest block that has any. */
  readonly words: readonly string[];
  /** The depth of that block's lines. */
  readonly depth: number;
  /** The place of the field the search ended at. */
  readonly after?: number;
  /** The place of the line around that block, where the search ended at its start. */
  readonly over?: number;
}

/** A line whose words before it are read, as those before a field are. */
type Placed = Pick<ElementLine, "index" | "depth" | "ref" | "seen">;

interface Lined {
  readonly depth: number;
  readonly words: string;
  readonly asks: boolean;
}

/** Takes the lines under one of `depth` out of `lined`, which holds the nearest to it last. */
function dropUnder(lined: Lined[], depth: number) {
  while ((lined.at(-1)?.depth ?? -1) > depth) lined.pop();
}

// What a page tells a screen reader, which may repeat an answer and asks nothing.
export const TOLD = new Set(["alert", "log", "status"]);
// Every field and choice but a standing list, which may be the list's own.
const FIELDS = new Set(
  [...ASKS, ...ANSWERS].filter((role) => role !== "listbox" && role !== "option"),
);

/** Whether `list` is the only field between the heading at `index` before it and the next one. */
function isOnlyUnder({ lines, seenAt }: Read, index: number, list: ElementLine): boolean {
  // The heading may stand in a block of its own, beside those of the fields it is over.
  const between = lines.slice(index, list.index).map(depthOf);
  const depth = between.reduce((least, here) => (here === -1 ? least : Math.min(least, here)));
  for (let at = list.index + 1; at < lines.length; at += 1) {
    const here = depthOf(lines[at]);
    const role = seenAt.get(at)?.seen.role ?? "";
    if (here !== -1 && (here < depth || role === "heading")) return true;
    if (FIELDS.has(role)) return false;
  }
  return true;
}

/**
 * The words before `field`. With `list`, those before the part of the page that holds that list and
 * its answer, where a heading counts over its only field, and what a screen reader is told does not.
 */
export function saidBefore(read: Read, field: Placed, list?: ElementLine): Said {
  // The lines before the field, the nearest first.
  const lined: Lined[] = [];
  // A named field reads no words out of a block that holds another field, as they may name that one.
  const named = list === undefined && !namelessIn(read, field);
  const reach = named ? reachOf(read, field) : -1;
  const asksIt = (words: string) => (named ? /[\p{L}\p{N}]/u.test(words) : !asksNothing(words));
  let after: number | undefined;
  let over: number | undefined;
  let [block, told] = [field.depth, false];
  for (let at = field.index - 1; at >= 0; at -= 1) {
    const line = read.lines[at] ?? "";
    const before = depthOf(line);
    if (before === -1) continue;
    const role = read.seenAt.get(at)?.seen.role ?? "";
    const asks = asksIn(read, read.seenAt.get(at));
    // An option is its list's, which comes before it.
    if (role === "option") continue;
    if (asks || ANSWERS.has(role)) {
      // The lines under that field are its own, as its value is, and so are those of its block.
      dropUnder(lined, before > block ? before - 1 : before);
      if (asks) after = at;
      break;
    }
    if (before < block) {
      // A line around the field ends its block, and says nothing beside it.
      if (told) over = at;
      if (told || reach >= before || (named && role === "iframe")) break;
      block = before;
      continue;
    }
    if (list !== undefined && (TOLD.has(role) || role === "heading")) {
      dropUnder(lined, before);
      told = lined.some((one) => one.asks);
      if (TOLD.has(role)) continue;
      if (!isBirthDate(wordsIn(line)) && !isOnlyUnder(read, at, list)) break;
    }
    const words = wordsIn(line);
    const isAsking = asksIt(words);
    told ||= isAsking;
    lined.push({ depth: before, words, asks: isAsking });
  }
  const words = lined.flatMap((line) => (line.words === "" ? [] : [line.words])).toReversed();
  return {
    words,
    depth: block,
    ...(after === undefined ? {} : { after }),
    ...(over === undefined ? {} : { over }),
  };
}

/** The options right in `field`, or none where the read shows something else first in it. */
export function optionsOf({ lines, seenAt }: Read, { index, depth }: ElementLine): string[] {
  const options: string[] = [];
  for (let at = index + 1; depthOf(lines[at]) > depth; at += 1) {
    const seen = seenAt.get(at)?.seen;
    if (seen?.role === "option") options.push(seen.name);
    else if (options.length === 0) return [];
  }
  return options;
}

/** Whether `field` may show its answer in the words beside it, as a list a page draws does. */
const drawsBeside = (read: Read, field: ElementLine): boolean =>
  read.lists.has(field.ref ?? "") ||
  (field.seen.role === "combobox" && optionsOf(read, field).length === 0);

// Words that end so ask something themselves, so they are no answer.
const QUESTION = /[?؟？:：*✱]\s*$/u;

/**
 * Whether the last of `words` is a question, but for a mark and what says how to answer, which may
 * stand after it. An answer stands after a caption.
 */
const endsAsking = (words: readonly string[]): boolean =>
  QUESTION.test(words.findLast((one) => /[\p{L}\p{N}]/u.test(one) && !tellsHow(one)) ?? "");

/** What the field before asks, where its words stand over the line at `index` too. */
function sharedWith(read: Read, after: number, index: number, before: Asked | undefined) {
  if (before?.depth === undefined) return undefined;
  const { depth } = before;
  const between = read.lines.slice(after + 1, index + 1).map(depthOf);
  return between.every((here) => here === -1 || here >= depth) ? before : undefined;
}

/**
 * What `field` asks by the words over the part of the page that holds it and `said`, the words
 * beside it, when only the person gives that. A list a page draws shows its answer in its own part,
 * so its question may stand over that, and over the lists before it, as those of one date.
 */
export function askedOver(
  read: Read,
  field: ElementLine,
  said: Said,
  asked: ReadonlyMap<number, Asked>,
): Asked | undefined {
  const { role, name, groups = [] } = field.seen;
  const { over } = said;
  if (over === undefined || !asksNothing(name) || !drawsBeside(read, field)) return undefined;
  if (endsAsking(said.words)) return undefined;
  const line = { index: over, depth: depthOf(read.lines[over]), seen: field.seen };
  const { words, depth, after } = saidBefore(read, line, field);
  let found: Asked = { words: words.join(" "), groups, depth };
  if (after !== undefined && words.every(asksNothing)) {
    const before = sharedWith(read, after, field.index, asked.get(after));
    found = { ...found, words: inherited(before, groups), depth: before?.depth ?? depth };
  }
  const asks = { role, name, groups, beside: found.words };
  return found.words !== "" && isPersonsField(asks) ? found : undefined;
}
