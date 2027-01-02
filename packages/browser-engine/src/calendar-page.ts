// Finds the days of a calendar the page draws, and the lists beside them that hold its month and its
// year. Each function runs inside Chromium, for calendar.ts, and reads the page through the browser's
// own prototypes. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { CalendarField } from "./calendar-date.ts";
import type { Kit } from "./written.ts";

/** The parts of a page that show a number of one or two digits, and those numbers, in order. */
export interface Numbers {
  /** The box they were read for. */
  readonly box: unknown;
  readonly cells: readonly unknown[];
  readonly words: readonly string[];
  /** The lists and boxes a person sees. */
  readonly fields: readonly unknown[];
  /** The parts a person sees whose own words hold a number of four digits, as a year has. */
  readonly years: readonly unknown[];
  /** The buttons and links a person sees. */
  readonly buttons: readonly unknown[];
  /** True for a page too long to read whole, of which nothing is known. */
  readonly unread?: true;
}

/**
 * Every part a person sees around `box` that shows a short number and no other word, and every list
 * and box, less those of `before`, as what stood there may be another box's or an answer.
 */
export function numbersOnPage(
  box: unknown,
  { kit, before }: { kit: Kit; before?: Numbers | undefined },
): Numbers {
  const { call, charge, listOf, state } = kit;
  const empty = { cells: [], words: [], fields: [], years: [], buttons: [] };
  const none = { box, ...empty, unread: true } as const;
  if (before?.unread === true) return none;
  const stood = new Set(before && [...before.cells, ...before.fields, ...before.years]);
  const [cells, words, years]: [unknown[], string[], unknown[]] = [[], [], []];
  const sees = (part: unknown) =>
    !stood.has(part) &&
    call("Element", "checkVisibility", part, { visibilityProperty: true }) === true;
  const root = call("Node", "getRootNode", box);
  const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
  const fields = listOf(call(kind, "querySelectorAll", root, "select, input")).filter(sees);
  const texts = call("Document", "createTreeWalker", call("Node", "ownerDocument", box), root, 4);
  while (!state.unread) {
    const text = call("TreeWalker", "nextNode", texts);
    if (text === null || text === undefined) break;
    charge(1);
    const said = String(call("Node", "nodeValue", text)).trim();
    const isYear = /(?<!\p{Nd})\p{Nd}{4}(?!\p{Nd})/u.test(said);
    if (!isYear && !/^\p{Nd}{1,2}$/u.test(said)) continue;
    let cell = call("Node", "parentElement", text);
    if (isYear) {
      if (sees(cell)) years.push(cell);
      continue;
    }
    const name = () => String(call("Node", "nodeName", cell)).toUpperCase();
    // A link in a cell is pressed for the cell, as a press on a link may move the page.
    while (name() === "A") cell = call("Node", "parentElement", cell);
    if (name() === "OPTION" || !sees(cell)) continue;
    cells.push(cell);
    words.push(said);
  }
  const pressed = new Set(before?.buttons);
  const presses = 'a, button, summary, [role~="button" i], [role~="link" i]';
  const styleOf = (part: unknown, name: string) => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const style: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [part]) : undefined;
    return call("CSSStyleDeclaration", "getPropertyValue", style, name);
  };
  // One with `display: contents` has no box of its own, and is drawn where the part around it is.
  const isDrawn = (part: unknown): boolean =>
    call("Element", "checkVisibility", part) === true ||
    (part !== null &&
      part !== undefined &&
      styleOf(part, "display") === "contents" &&
      isDrawn(call("Node", "parentElement", part)));
  const shows = (part: unknown) => styleOf(part, "visibility") === "visible" && isDrawn(part);
  const buttons = listOf(call(kind, "querySelectorAll", root, presses)).filter(
    (one) =>
      !pressed.has(one) &&
      [one, ...listOf(call("Element", "querySelectorAll", one, "*"))].some(shows),
  );
  return state.unread ? none : { box, cells, words, fields, years, buttons };
}

export interface Fields {
  readonly fields: readonly unknown[];
  readonly read: readonly CalendarField[];
  /** True where one of them may be an answer of the form, or is switched off. */
  readonly theirs?: true;
}

/**
 * The lists and boxes of the calendar that holds the cells `at` to `at + days - 1`: those in the
 * first part around them that has any. That part does not hold `box`. Each came with the calendar,
 * and none has a name to send an answer by, or it is a field of the form.
 */
export function fieldsAround(
  box: unknown,
  { kit, numbers, at, days }: { kit: Kit; numbers: Numbers; at: number; days: number },
): Fields {
  const { call, listOf } = kit;
  const none = { fields: [], read: [] };
  const holds = (part: unknown, node: unknown) => call("Node", "contains", part, node) === true;
  const is = (node: unknown, what: string) => call("Element", "matches", node, what) === true;
  const said = (kind: string, node: unknown) => String(call(kind, "value", node));
  const [first, last] = [numbers.cells[at], numbers.cells[at + days - 1]];
  let part = first;
  for (let steps = 0; steps < 12; steps += 1) {
    part = call("Node", "parentElement", part);
    if (part === null || part === undefined || holds(part, box)) return none;
    if (!holds(part, last)) continue;
    const fields = listOf(call("Element", "querySelectorAll", part, "select, input")).filter(
      (one) => call("Element", "checkVisibility", one, { visibilityProperty: true }) === true,
    );
    if (fields.length === 0) continue;
    const own = "select, input:is([type=text i], [type=number i], [type=tel i], :not([type]))";
    const theirs = (one: unknown) =>
      !numbers.fields.includes(one) ||
      !is(one, own) ||
      is(one, ":disabled, [readonly], [name]:not([name=''])");
    if (fields.some(theirs)) return { ...none, theirs: true };
    const read = fields.map((field) => {
      if (!is(field, "select")) return { value: said("HTMLInputElement", field) };
      const options = listOf(call("HTMLSelectElement", "options", field)).map((option) => ({
        value: said("HTMLOptionElement", option),
        words: String(call("HTMLOptionElement", "text", option)),
        off: is(option, ":disabled"),
      }));
      return { value: said("HTMLSelectElement", field), options };
    });
    return kit.state.unread ? none : { fields, read };
  }
  return none;
}

/** Takes the focus from the list or box of the calendar in `opened` that has it, if one does. */
export function letGo(
  box: unknown,
  { kit: { call }, opened }: { kit: Kit; opened: Numbers },
): void {
  const active = call("Document", "activeElement", call("Node", "ownerDocument", box));
  if (opened.fields.includes(active)) call("HTMLElement", "blur", active);
}
