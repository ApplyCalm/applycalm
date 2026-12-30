// Reads back what a field shows after an option was pressed, so a pick counts only once the page
// shows it (combobox.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { pressSettled } from "./agent-press.ts";
import { dispatchButton, type Press } from "./click.ts";
import { type Before, findLinkedListboxes, readLinkedIds } from "./combobox-page.ts";
import { openedBoxes, waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { personsNow } from "./step.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork">;

// How long the page may take to show a pick, as one that saves it to its site first does.
const KEEP_MS = 3000;
// How long one may take to show any sign of a click before the mouse's button is tried.
const HEARS_MS = 500;
const POLL_MS = 40;

/** What a field shows as its answer, and what its list says of the option. */
export interface Answer {
  /** The text the field holds. */
  readonly value: string;
  /**
   * The words of each part drawn around the field, up to the next field, less its list, and what
   * each hidden input there holds.
   */
  readonly texts: readonly string[];
  /**
   * Words that may be the field's name, so only new ones count: the others in the label around it,
   * and the label of a part that shows no words.
   */
  readonly named: readonly string[];
  /** Whether the option is still on the page with the same words. */
  readonly there: boolean;
  /** Whether the option says it is chosen. */
  readonly chosen: boolean;
  /** Whether the option's list lets a person pick several. */
  readonly several: boolean;
  /** Whether the list still shows, though perhaps without the option, as when it was picked. */
  readonly open: boolean;
}

interface Asked {
  readonly before: Before;
  readonly boxes: unknown;
  readonly target: unknown;
  readonly words: string;
  readonly whole: string;
}

interface ReaderOf {
  readonly reader: { readonly read: () => Shown };
}

/** The lists a field has now: `boxes`, and what its page drew in place of one or beside it. */
function boxesOnPage(
  { lists }: Before,
  { boxes, named, opened }: { boxes: unknown; named: unknown[]; opened: unknown[] },
): unknown[] {
  const first: unknown[] = Array.isArray(boxes) ? boxes : [];
  const gone = first.some((box) => lists.kit.call("Node", "isConnected", box) !== true);
  return [...new Set([...first, ...named, ...(gone ? opened : [])])];
}

/** The largest part of the page around `field` that holds no other field, the lists left out. */
function blockOnPage(
  field: unknown,
  { before: { lists }, boxes }: Pick<Asked, "before" | "boxes">,
) {
  lists.again();
  const { call, state } = lists.kit;
  const tag = (node: unknown) => String(call("Node", "nodeName", node)).toUpperCase();
  const isField = (node: unknown): boolean => {
    if (lists.attribute(node, "aria-hidden") === "true") return false;
    if (tag(node) === "INPUT") return lists.attribute(node, "type").toLowerCase() !== "hidden";
    if (["SELECT", "TEXTAREA"].includes(tag(node))) return true;
    if (lists.attribute(node, "aria-haspopup").toLowerCase() === "listbox") return true;
    return lists.roles(node).some((role) => ["combobox", "textbox", "spinbutton"].includes(role));
  };
  const others = (node: unknown): boolean =>
    lists.inside(node).some((child) => {
      const left = child === field || (Array.isArray(boxes) && boxes.includes(child));
      if (left || call("Node", "nodeType", child) !== 1) return false;
      return isField(child) || others(child);
    });
  let block = field;
  for (let up = lists.around(field), steps = 0; steps < 12; up = lists.around(up), steps += 1) {
    if (up === null || up === undefined || state.unread) break;
    if (["FORM", "FIELDSET", "MAIN", "BODY"].includes(tag(up)) || others(up)) break;
    block = up;
  }
  return block;
}

type Shown = Pick<Answer, "value" | "texts" | "named">;

/** The reader of what `field` shows in `block`, which reads when `answerOnPage` asks. */
function readerOnPage(
  field: unknown,
  { before: { lists }, boxes, block }: Pick<Asked, "before" | "boxes"> & { block: unknown },
): { readonly read: () => Shown } {
  const { call } = lists.kit;
  const tag = (node: unknown) => String(call("Node", "nodeName", node)).toUpperCase();
  const isText = (node: unknown) => call("Node", "nodeType", node) === 3;
  const holders = [field];
  for (let up = field; up !== block && holders.length < 16; holders.push(up)) up = lists.around(up);
  const valueOf = (node: unknown): string => {
    const kinds = { INPUT: "HTMLInputElement", TEXTAREA: "HTMLTextAreaElement" };
    const kind = Object.entries(kinds).find(([one]) => tag(node) === one);
    const held = kind === undefined ? "" : call(kind[1], "value", node);
    return typeof held === "string" ? held.replace(/\s+/g, " ").trim() : "";
  };
  // The page names the field, or tells a screen reader of its list, with words that are no answer.
  const left = (node: unknown): boolean =>
    ["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "SELECT", "LEGEND"].includes(tag(node)) ||
    (tag(node) === "LABEL" && !holders.includes(node)) ||
    (Array.isArray(boxes) && boxes.includes(node)) ||
    ["polite", "assertive"].includes(lists.attribute(node, "aria-live").toLowerCase()) ||
    lists.roles(node).some((role) => ["status", "alert", "log"].includes(role)) ||
    !lists.drawn(node);
  const read = (): Shown => {
    const [texts, named]: [string[], string[]] = [[], []];
    const keep = (said: string, into = texts) => {
      const one = said.replace(/\s+/g, " ").trim();
      if (one !== "" && one.length <= 300) into.push(one);
    };
    const from = (node: unknown, into: string[]): string => {
      const text = isText(node) ? call("Node", "nodeValue", node) : undefined;
      if (typeof text === "string") return text;
      if (call("Node", "nodeType", node) !== 1) return "";
      // A drawn list often puts what its form sends in a hidden input beside it.
      if (lists.attribute(node, "type").toLowerCase() === "hidden") keep(valueOf(node), into);
      if (left(node)) return "";
      if (node !== field) keep(valueOf(node), into);
      const each = lists.inside(node).map((child) => {
        const names = tag(node) === "LABEL" && !holders.includes(child);
        const said = from(child, names ? named : into);
        if (names) keep(said, named);
        return { own: isText(child), said: names ? "" : said };
      });
      const said = each.map((one) => one.said).join("");
      const own = each.map((one) => (one.own ? one.said : "")).join("");
      keep(said, into);
      // The words beside a chip's own button to take it out.
      if (own !== said) keep(own, into);
      // A patch of colour or a picture says its answer only in its label.
      if (said.trim() === "" && node !== field)
        keep(lists.attribute(node, "aria-label") || lists.attribute(node, "alt"), named);
      return said;
    };
    from(block, texts);
    return { value: valueOf(field), texts, named };
  };
  return { read };
}

function answerOnPage(
  _: unknown,
  { before: { lists }, boxes, target, words, whole, reader }: Asked & ReaderOf,
): Answer {
  lists.again();
  const { call, state } = lists.kit;
  const all: unknown[] = Array.isArray(boxes) ? boxes : [];
  const shown = reader.read();
  // A tip that closes changes what the option shows, and not what it holds.
  const same = () => (lists.words(target) || lists.label(target)) === (whole || words);
  // No option is asked about before the list opens.
  const there = target !== null && same() && call("Node", "isConnected", target) === true;
  const says = (name: string) => lists.attribute(target, name).toLowerCase() === "true";
  const several = all.some((box) => lists.attribute(box, "aria-multiselectable") === "true");
  const chosen = there && (says("aria-selected") || says("aria-checked"));
  const open = all.some((box) => lists.options(box).some(lists.visible));
  // An answer the page kept back proves nothing, so it reads as one that shows none.
  const nothing = { value: "", texts: [], named: [], there: false, chosen: false };
  return state.unread
    ? { ...nothing, several, open: true }
    : { ...shown, there, chosen, several, open };
}

// A page may write an accent as a mark of its own, which is the same letter to a person.
const composed = (words: string): string => words.normalize("NFC");

// Wide letters, digits and marks and half-width kana, which Japanese and Chinese pages mix with the
// usual ones, as one. No other letter is folded, as "10²" and "102" may be two options.
const OTHER_WIDTH = /[\uFF01-\uFF5E\u3000\uFF61-\uFF9F]+/gu;
const plain = (words: string) =>
  composed(words.replaceAll(OTHER_WIDTH, (run) => run.normalize("NFKC"))).toLowerCase();
const lettersOf = (words: string) =>
  plain(words)
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
// A bracket or a wide mark parts two words with no space, as in "日本（+81）", and so does a code.
const wordsOf = (words: string) =>
  plain(words.replaceAll(/[()（）、，；／・･]/g, " "))
    .replaceAll(/(?=\+\d)/g, " ")
    .trim()
    .split(/\s+/)
    .map((word) => word.replaceAll(/^[(),;،؛]+|[(),;،؛]+$/g, ""));

/** Whether `text` is a short form of the words in `whole`, as "+99" is of "Testland (+99)". */
function shortens(text: string, whole: readonly string[]): boolean {
  const part = wordsOf(text);
  return (
    text.length > 1 &&
    whole.some((_, at) => part.every((word, next) => word !== "" && word === whole[at + next]))
  );
}

// A longer text than this, which a page can put in a field, lists no picks.
const LONGEST_LISTED = 5000;
const SEPARATOR = /\s*([,;،؛、，；])\s*/;
/** The parts of `text`, each with the mark that follows it after it. */
const piecesOf = (text: string): readonly string[] => composed(text).split(SEPARATOR);

interface Written {
  readonly texts: ReadonlySet<string>;
  /** The words of each, in the order of the list. */
  readonly words: readonly (readonly string[])[];
  /** Those that have a comma or such a mark of their own, as "Harbour, West", in pieces. */
  readonly joined: ReadonlySet<string>;
}

const inOne = (pieces: readonly string[]): string => pieces.map(plain).join("\n");

// A list can hold thousands of options, and a pick asks about them each time it reads the field.
const writings = new WeakMap<readonly string[], Written>();

/** How the options of `every` are written. */
function writtenIn(every: readonly string[]): Written {
  const known = writings.get(every);
  if (known !== undefined) return known;
  const options = every.map(composed);
  const joined = options
    .map(piecesOf)
    .filter((pieces) => pieces.length > 1 && !pieces.includes(""))
    .map(inOne);
  const made = {
    texts: new Set(options.map(plain)),
    words: options.map(wordsOf),
    joined: new Set(joined),
  };
  writings.set(every, made);
  return made;
}

/** Each place where `all` has `one`. */
function* placesOf(one: string, all: string): Generator<number> {
  for (let at = all.indexOf(one); at >= 0; at = all.indexOf(one, at + 1)) yield at;
}

/** Where in `pieces` the parts stand of any option of `every` but `words`, with its own marks. */
function takenIn(pieces: readonly string[], words: string, every: readonly string[]) {
  const { texts, joined } = writtenIn(every);
  const [own, all] = [inOne(piecesOf(words)), inOne(pieces)];
  const seen = all.split("\n");
  const pieceAt = seen.flatMap((piece, at) => Array.from(`${piece}\n`, () => at));
  // What stands beside the field can run on from it, as in "Harbour, WestRequired". A part that is
  // an option by itself, as "Western" is, holds no other one.
  const ends = (at: number, whole: boolean) =>
    whole || !(seen[at] === plain(words) || texts.has(seen[at] ?? ""));
  const spanOf = (from: number, to: number): readonly number[] => {
    const [first, last] = [pieceAt[from] ?? 0, pieceAt[to - 1] ?? 0];
    const stands =
      ends(first, from === 0 || all[from - 1] === "\n") &&
      ends(last, to === all.length || all[to] === "\n");
    return stands ? Array.from({ length: last - first + 1 }, (_, at) => first + at) : [];
  };
  const taken = new Set<number>();
  for (const option of joined)
    for (const from of option === own ? [] : placesOf(option, all))
      for (const at of spanOf(from, from + option.length)) taken.add(at);
  return taken;
}

/**
 * `text`, and each part of it when it lists several, as "Spade, Rake" does. The parts of another
 * option of `every` than `words`, written with the same marks, are that option and no other one.
 */
function partsOf(text: string, words: string, every: readonly string[]): readonly string[] {
  const pieces = text.length > LONGEST_LISTED ? [] : piecesOf(text);
  if (pieces.length < 2) return [composed(text)];
  const taken = takenIn(pieces, words, every);
  return [composed(text), ...pieces.filter((_, at) => at % 2 === 0 && !taken.has(at))];
}

/**
 * Whether the field already holds the option, so a press could only take it out: the option says it
 * is chosen, and the field showed its words at `start`. A list may call the option its keys stand on
 * chosen, so neither that alone nor words the agent typed prove it.
 */
export const holdsPick = (
  words: string,
  { chosen }: Answer,
  start?: Answer,
  every: readonly string[] = [],
): boolean => {
  if (words === "" || !chosen) return false;
  const shown = start === undefined ? [] : [...start.texts, start.value];
  const parts = shown.flatMap((one) => partsOf(one, words, every));
  return parts.includes(composed(words));
};

/** Whether a press took out an option its list had chosen, as the field showed no words of it. */
export const tookOut = (was: Answer, now: Answer): boolean =>
  was.chosen && now.several && now.there && !now.chosen;

const newTexts = (was: Answer, now: Answer) => {
  const before = [...was.texts, ...was.named].map(composed);
  return [...now.texts, ...now.named].map(composed).filter((one) => !before.includes(one));
};

/**
 * What tells whether an answer shows the option of `words`, one of `offered`, against `was`. `every`
 * holds the words of the whole list, of which `offered` may be the first ones.
 */
function shownBy(
  words: string,
  was: Answer,
  { offered, every }: { readonly offered: readonly string[]; readonly every: readonly string[] },
) {
  const others = offered.map(composed).filter((one) => one !== composed(words));
  const alike = !others.some((one) => lettersOf(one) === lettersOf(words));
  // A page may join an option's parts with a comma that the option itself does not write.
  const same = (one: string) =>
    words !== "" &&
    (composed(one).toLowerCase() === composed(words).toLowerCase() ||
      (alike && lettersOf(one) !== "" && lettersOf(one) === lettersOf(words)));
  const times = (texts: readonly string[]) =>
    texts.flatMap((one) => partsOf(one, words, every)).filter(same).length;
  const beside = (now: Answer) =>
    times(now.texts) > times(was.texts) || times(now.named) > times(was.named);
  return {
    others,
    beside,
    /** Shows the words, and did not before. */
    newly: (now: Answer) => beside(now) || (same(now.value) && !same(was.value)),
    shows: (now: Answer) => times(now.texts) > 0 || same(now.value),
  };
}

interface Reads {
  readonly was: Answer;
  readonly now: Answer;
}

/**
 * Whether the field shows the option of `words` as its answer: it shows the words now and did not
 * before the press, or shows them with its list closed, or the option says it is chosen since, or
 * the field shows a short form of them. What is short for another option of `offered` too, as "+1" is
 * of two countries, proves neither, and what are the words of any other option proves only that one,
 * as "React" is no pick of "React Native". Where a press can take an option out and leave another,
 * the short form of any other one proves none. An option with no words is known only by what it says.
 */
export function showsPick(
  words: string,
  { was, now }: Reads,
  offered: readonly string[],
  every: readonly string[] = offered,
): boolean {
  if (now.chosen && !was.chosen) return true;
  const { newly, shows } = shownBy(words, was, { offered, every });
  if (newly(now) || (!now.open && shows(now))) return true;
  const [had, holds] = [composed(was.value), composed(now.value)];
  const fresh = [...newTexts(was, now), ...(holds === had ? [] : [holds])];
  // The same option written with other brackets is no other one.
  const own = wordsOf(words);
  const others = writtenIn(now.several ? every : offered).words;
  const isOther = (one: string) =>
    (plain(one) !== plain(words) && writtenIn(every).texts.has(plain(one))) ||
    others.some((other) => other.join(" ") !== own.join(" ") && shortens(one, other));
  return fresh.some((one) => shortens(one, own) && !isOther(one));
}

/** Whether the field, which showed the pick as `now`, shows it no more once its list was closed. */
export function lostPick(
  words: string,
  { was, now, end }: Reads & { readonly end: Answer },
  offered: readonly string[],
  every: readonly string[] = offered,
): boolean {
  const { newly } = shownBy(words, was, { offered, every });
  if (newly(now)) return !newly(end);
  const shows = (one: Answer, all = every) =>
    showsPick(words, { was, now: { ...one, chosen: false } }, offered, all);
  if (shows(now)) return !shows(end);
  // The option told of the pick, and what the field showed may be short for it.
  if (shows(now, offered)) return !shows(end, offered);
  // Only the option told of the pick, and its list may be gone, so what else came must have stayed.
  // A list may say it of the option its keys stand on, so with nothing shown it proves no pick.
  const came = newTexts(was, now);
  const left = newTexts(was, end);
  if (came.length === 0) return end.there ? !end.chosen : !shows(end);
  return (end.there && !end.chosen) || !came.some((one) => left.includes(one));
}

/**
 * Whether the words the agent typed still stand in the field beside the answer the pick gave it. In
 * a list with one pick they can be the answer, so they count only when they are not its words.
 */
export function typedStays(words: string, { was, now }: Reads, typed: string): boolean {
  if (composed(now.value) !== composed(typed.replace(/\s+/g, " ").trim())) return false;
  if (now.several) return newTexts(was, now).length > 0;
  return (
    composed(now.value) !== composed(words) &&
    shownBy(words, was, { offered: [], every: [] }).beside(now)
  );
}

/** Whether both show the same answer, so nothing of a pick that did not hold is left. */
export const sameAnswer = (one: Answer, other: Answer): boolean =>
  composed(one.value) === composed(other.value) &&
  composed(one.texts.join("\n")) === composed(other.texts.join("\n")) &&
  composed(one.named.join("\n")) === composed(other.named.join("\n"));

export interface Read {
  readonly before: JSHandle<Before>;
  readonly boxes: JSHandle<unknown>;
  readonly target: ElementHandle | null;
  readonly words: string;
  /** Every word the option holds, also one its page hides. */
  readonly whole: string;
}

/** The lists of `element` now, as its page may draw one anew after a press. */
async function boxesNow(
  element: ElementHandle,
  { before, boxes }: Read,
): Promise<JSHandle<unknown[]>> {
  const ids = await element.evaluate(readLinkedIds);
  const named = await element.evaluateHandle(findLinkedListboxes, { ids, before });
  const opened = await openedBoxes(element, before);
  try {
    return await before.evaluateHandle(boxesOnPage, { boxes, named, opened });
  } finally {
    await Promise.all([named.dispose(), opened.dispose()]);
  }
}

/** What `target`, an option, is known by to the agent, and every word it holds. */
export const saidOf = (
  target: ElementHandle,
  before: JSHandle<Before>,
): Promise<{ readonly words: string; readonly whole: string }> =>
  target.evaluate(
    (one, { lists }) => ({ words: lists.says(one), whole: lists.words(one) }),
    before,
  );

/** What `element` shows as its answer now. */
export async function answerNow(element: ElementHandle, asked: Read): Promise<Answer> {
  const boxes = await boxesNow(element, asked);
  const block = await element.evaluateHandle(blockOnPage, { ...asked, boxes });
  const reader = await element.evaluateHandle(readerOnPage, { ...asked, boxes, block });
  try {
    return await element.evaluate(answerOnPage, { ...asked, boxes, reader });
  } finally {
    await Promise.all([boxes.dispose(), block.dispose(), reader.dispose()]);
  }
}

/** What the field shows with no list open. */
export async function showsNow(element: ElementHandle, before: JSHandle<Before>): Promise<Answer> {
  const boxes = await before.evaluateHandle((): unknown[] => []);
  try {
    return await answerNow(element, { before, boxes, target: null, words: "", whole: "" });
  } finally {
    await boxes.dispose();
  }
}

/** Whether the option still stands in its open list after a press, and nothing came of it. */
const heardNothing = (was: Answer, now: Answer): boolean =>
  now.open && now.there && was.chosen === now.chosen && sameAnswer(was, now);

type Kept = {
  readonly page: WebContents;
  readonly was: Answer;
  readonly offered: readonly string[];
  readonly every: readonly string[];
} & Working & {
    /** Presses the option again, by the mouse's button once the page heard nothing of the click. */
    readonly press: (by: Press) => Promise<boolean>;
  };

/** A pick the field shows, with the words that proved it and those of the options beside it. */
export interface Picked extends Reads {
  readonly asked: Read;
  readonly proof: {
    readonly words: string;
    readonly others: readonly string[];
    readonly every: readonly string[];
  };
}

/**
 * Waits until the field shows the pick, and says what it shows when it never does. A field may show
 * words its option hides, as "Bachelor of Science" for one cut short.
 */
export async function keptPick(
  element: ElementHandle,
  asked: Read,
  { was, offered, press, ...state }: Kept,
): Promise<{ readonly picked?: Picked; readonly now: Answer }> {
  const { words, whole } = asked;
  const besides = (all: readonly string[]) => all.filter((one) => one !== words);
  const [others, every] = [besides(offered), besides(state.every)];
  const pressed = Date.now();
  let deadline = pressed + KEEP_MS;
  let tried = false;
  for (;;) {
    const now = await answerNow(element, asked);
    const by = [words, whole].find((one) => showsPick(one, { was, now }, others, every));
    if (by !== undefined)
      return { picked: { asked, was, now, proof: { words: by, others, every } }, now };
    if (Date.now() >= deadline || personsNow(state)) return { now };
    // A page that still asks its site for something heard the click.
    const quiet =
      Date.now() >= pressed + HEARS_MS && pressSettled(state.page, Date.now(), HEARS_MS);
    if (!tried && quiet && heardNothing(was, now)) {
      tried = true;
      state.stillAtWork();
      if (await press(dispatchButton)) deadline = Date.now() + KEEP_MS;
    }
    await waitNodeSlice(POLL_MS, state.ended);
  }
}
