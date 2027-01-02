// Finds the days of a calendar the page draws, and the lists beside them that hold its month and its
// year, or its title and its arrows. Each function runs inside Chromium, for calendar.ts, and reads the page through the browser's
// own prototypes. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { CalendarField } from "./calendar-date.ts";
import type { Beside } from "./calendar-title.ts";
import type { Kit } from "./written.ts";

/** The parts of a page that show a number of one or two digits, and those numbers, in order. */
export interface Numbers {
  /** The box they were read for. */
  readonly box: unknown;
  readonly cells: readonly unknown[];
  readonly words: readonly string[];
  /** The lists and boxes a person sees. */
  readonly fields: readonly unknown[];
  /** Every part a person sees, but the options of lists. */
  readonly parts: readonly unknown[];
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
  const none = { box, cells: [], words: [], fields: [], parts: [], unread: true } as const;
  if (before?.unread === true) return none;
  const stood = new Set([...(before?.cells ?? []), ...(before?.fields ?? [])]);
  const [cells, words]: [unknown[], string[]] = [[], []];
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
    if (!/^\p{Nd}{1,2}$/u.test(said)) continue;
    let cell = call("Node", "parentElement", text);
    const name = () => String(call("Node", "nodeName", cell)).toUpperCase();
    // A link in a cell is pressed for the cell, as a press on a link may move the page.
    while (name() === "A") cell = call("Node", "parentElement", cell);
    if (name() === "OPTION" || !sees(cell)) continue;
    cells.push(cell);
    words.push(said);
  }
  const drawn = new Set(before?.parts);
  const all = listOf(call(kind, "querySelectorAll", root, ":not(option)"));
  const shows = (part: unknown) =>
    call("Element", "checkVisibility", part, { visibilityProperty: true }) === true;
  const parts = all.filter((part) => !drawn.has(part) && shows(part));
  return state.unread ? none : { box, cells, words, fields, parts };
}

export interface Fields {
  readonly fields: readonly unknown[];
  readonly read: readonly CalendarField[];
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
    if (fields.some(theirs)) return none;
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

/** Whether a person can press `cell` now: it shows, and neither it nor a part around it is off. */
export function dayIsOn(cell: unknown, { call }: Kit): boolean {
  const off = ':disabled, [aria-disabled="true" i], [inert]';
  return (
    call("Element", "checkVisibility", cell, { visibilityProperty: true }) === true &&
    call("Element", "closest", cell, off) === null
  );
}

/** Takes the focus from the list or box of the calendar in `opened` that has it, if one does. */
export function letGo(
  box: unknown,
  { kit: { call }, opened }: { kit: Kit; opened: Numbers },
): void {
  const active = call("Document", "activeElement", call("Node", "ownerDocument", box));
  if (opened.fields.includes(active)) call("HTMLElement", "blur", active);
}

/** The parts of a calendar beside the days of its month, and what each says. */
export interface BesideDays {
  readonly parts: readonly unknown[];
  readonly read: readonly Beside[];
}

/**
 * The parts beside the cells `at` to `at + days - 1`, in the widest part around them that does not
 * hold `box`. Each came with the calendar, as what stood before may be a step of the form.
 */
export function besideDays(
  box: unknown,
  { kit, numbers, at, days }: { kit: Kit; numbers: Numbers; at: number; days: number },
): BesideDays {
  const { call, charge, listOf, state } = kit;
  const holds = (part: unknown, node: unknown) => call("Node", "contains", part, node) === true;
  const month = numbers.cells.slice(at, at + days);
  let whole = month[0];
  for (let steps = 0; steps < 32; steps += 1) {
    const around = call("Node", "parentElement", whole);
    if (around === null || around === undefined || holds(around, box)) break;
    whole = around;
  }
  const came = new Set(numbers.parts);
  const doc = call("Node", "ownerDocument", box);
  // The words a person sees in a part, with the value of a box and the option a list shows.
  const saidIn = (part: unknown): string => {
    const words: string[] = [];
    const walker = call("Document", "createTreeWalker", doc, part, 5);
    while (!state.unread) {
      const node = call("TreeWalker", "nextNode", walker);
      if (node === null || node === undefined) break;
      charge(1);
      const isText = call("Node", "nodeType", node) === 3;
      if (!came.has(isText ? call("Node", "parentElement", node) : node)) continue;
      const kind = String(call("Node", "nodeName", node)).toUpperCase();
      if (isText) words.push(String(call("Node", "nodeValue", node)).trim());
      else if (kind === "INPUT") words.push(String(call("HTMLInputElement", "value", node)));
      else if (kind === "SELECT")
        for (const one of listOf(call("HTMLSelectElement", "selectedOptions", node)))
          words.push(String(call("HTMLOptionElement", "text", one)));
    }
    return words.filter((word) => word !== "").join(" ");
  };
  const told = (part: unknown, said: string) => {
    const own = listOf(call("Element", "getAttributeNames", part)).map(String);
    const has = (names: RegExp) =>
      own.flatMap((name) => {
        const value = names.test(name) ? call("Element", "getAttribute", part, name) : undefined;
        return typeof value === "string" ? [value] : [];
      });
    const label = [said, ...has(/^(?:aria-label|title|alt|value)$/)].join(" ");
    return { label, marks: has(/^(?:class|id|name|data-.*)$/).join(" ") };
  };
  const [parts, read]: [unknown[], Beside[]] = [[], []];
  for (const part of listOf(call("Element", "querySelectorAll", whole, ":not(option)"))) {
    if (!came.has(part) || month.some((day) => holds(part, day) || holds(day, part))) continue;
    const said = saidIn(part);
    // A part with more words is neither a title nor an arrow.
    if (said.length > 100) continue;
    const presses = 'button, a, [role="button" i], [role="link" i], [onclick]';
    const around = call("Element", "closest", call("Node", "parentElement", part), presses);
    const isIn = around !== null && around !== undefined && holds(whole, around);
    // One around the days as well is no button of an arrow.
    const outer =
      isIn && !holds(around, month[0]) ? told(around, saidIn(around)) : { label: "", marks: "" };
    parts.push(part);
    read.push({ said, ...told(part, said), outer });
  }
  return state.unread ? { parts: [], read: [] } : { parts, read };
}

/** The part that stands in all the others `at` some places of `parts`, or null when two stand apart. */
export function innermost(
  { parts }: BesideDays,
  { kit: { call }, at }: { kit: Kit; at: readonly number[] },
): unknown {
  const ones = at.map((place) => parts[place]);
  const isIn = (one: unknown) => ones.every((part) => call("Node", "contains", part, one) === true);
  return ones.find(isIn) ?? null;
}

/**
 * Presses `part` by a plain event, or by the mouse's button, which some calendars hear alone, and
 * gives whether it did. Nothing is pressed that is off or hidden, or that is or stands in a link, a
 * label or a button that sends its form. No browser acts on a script's own press by itself.
 */
export function pressPart(
  part: unknown,
  { kit: { call }, button }: { kit: Kit; button: boolean },
): boolean {
  const never =
    ':disabled, [aria-disabled="true" i], [inert], :any-link, label, summary, button:not([type="button" i]), input:not([type="button" i])';
  if (call("Element", "checkVisibility", part, { visibilityProperty: true }) !== true) return false;
  if (call("Element", "closest", part, never) !== null) return false;
  const mouse: unknown = Reflect.get(globalThis, "MouseEvent");
  const shared = { bubbles: true, composed: true, cancelable: true };
  const by = (type: string, buttons: number): unknown =>
    typeof mouse === "function"
      ? Reflect.construct(mouse, [type, { ...shared, button: 0, buttons }])
      : undefined;
  const events = button ? [by("mousedown", 1), by("mouseup", 0)] : [new Event("click", shared)];
  if (events.includes(undefined)) return false;
  for (const event of events) call("EventTarget", "dispatchEvent", part, event);
  return true;
}
