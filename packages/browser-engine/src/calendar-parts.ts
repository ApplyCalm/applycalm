// Reads the title and the other parts of a calendar that no lists turn, and presses an arrow or a day
// in it. Each function runs inside Chromium, for calendar.ts and calendar-turning.ts, and reads the
// page through the browser's own prototypes. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { Fields, Numbers } from "./calendar-page.ts";
import type { Piece } from "./calendar-proof.ts";
import type { Kit } from "./written.ts";

/** One month of days as its page drew it. */
export interface DaysOn {
  readonly kit: Kit;
  readonly numbers: Numbers;
  /** Where its first day stands in the cells of `numbers`, and how many they are. */
  readonly at: number;
  readonly days: number;
}

/** The parts that show a year, each with the parts around it, and what a person reads in each. */
export interface Chains {
  readonly parts: readonly (readonly unknown[])[];
  readonly said: readonly (readonly string[])[];
}

/** The parts around `box`'s calendar that may be its title. Each holds a year and none of its days. */
export function yearChains(box: unknown, { kit, numbers, at, days }: DaysOn): Chains {
  const { call, charge, listOf, state } = kit;
  const holds = (part: unknown, node: unknown) => call("Node", "contains", part, node) === true;
  const sees = (part: unknown) =>
    call("Element", "checkVisibility", part, { visibilityProperty: true }) === true;
  const kind = (node: unknown) => String(call("Node", "nodeName", node)).toUpperCase();
  const month = numbers.cells.slice(at, at + days);
  let whole = month[0];
  for (let steps = 0; steps < 32; steps += 1) {
    const around = call("Node", "parentElement", whole);
    if (around === null || around === undefined || holds(around, box)) break;
    whole = around;
  }
  const shown = (field: unknown): string =>
    kind(field) === "SELECT"
      ? listOf(call("HTMLSelectElement", "selectedOptions", field))
          .map((one) => String(call("HTMLOptionElement", "text", one)))
          .join(" ")
      : String(call("HTMLInputElement", "value", field));
  const isField = (node: unknown) => kind(node) === "SELECT" || kind(node) === "INPUT";
  // What a person reads in a part, with the value of a box and the option a list shows.
  const saidIn = (part: unknown): string => {
    if (isField(part)) return shown(part);
    const words: string[] = [];
    const doc = call("Node", "ownerDocument", box);
    const walker = call("Document", "createTreeWalker", doc, part, 5);
    while (!state.unread) {
      const node = call("TreeWalker", "nextNode", walker);
      if (node === null || node === undefined) break;
      charge(1);
      const isText = call("Node", "nodeType", node) === 3;
      const around = isText ? call("Node", "parentElement", node) : node;
      if ((!isText && !isField(node)) || kind(around) === "OPTION" || !sees(around)) continue;
      words.push(isText ? String(call("Node", "nodeValue", node)) : shown(node));
    }
    return words.join(" ").replaceAll(/\s+/g, " ");
  };
  const spots = [
    ...numbers.years,
    ...numbers.fields.filter((one) => /^\p{Nd}{4}$/u.test(shown(one).trim())),
  ].filter((one) => holds(whole, one));
  const [parts, said]: [unknown[][], string[][]] = [[], []];
  for (const spot of spots) {
    const [links, words]: [unknown[], string[]] = [[], []];
    let part: unknown = spot;
    while (links.length < 6 && part !== whole && !month.some((day) => holds(part, day))) {
      const read = saidIn(part);
      // A part with more words is no title, and none around it is.
      if (read.length > 100) break;
      links.push(part);
      words.push(read);
      part = call("Node", "parentElement", part);
    }
    parts.push(links);
    said.push(words);
  }
  return state.unread ? { parts: [], said: [] } : { parts, said };
}

/** A calendar on its page: the smallest part that holds its title and all its days. */
export interface Found {
  readonly calendar: unknown;
  /** The calendar, or the part around it when that is small and does not hold the box. */
  readonly scope: unknown;
  /** The parts in `scope`, less the days and the empty cells beside them, in the page's order. */
  readonly parts: readonly unknown[];
  readonly titles: readonly unknown[];
}

interface Asked {
  readonly days: DaysOn;
  readonly fields: Fields;
  readonly chains: Chains;
  /** Where the title stands in `chains`, once for each year that is part of it. */
  readonly places: readonly (readonly [chain: number, link: number])[];
}

/** The calendar with that title, unless it holds a field that `fields` does not know as its own. */
export function calendarAround(
  box: unknown,
  { days: { kit, numbers, at, days }, fields, chains, places }: Asked,
): Found | null {
  const { call, listOf, state } = kit;
  const holds = (part: unknown, node: unknown) => call("Node", "contains", part, node) === true;
  const around = (part: unknown) => call("Node", "parentElement", part);
  const kind = (node: unknown) => String(call("Node", "nodeName", node)).toUpperCase();
  const inside = (part: unknown, what: string) =>
    listOf(call("Element", "querySelectorAll", part, what));
  const month = numbers.cells.slice(at, at + days);
  const titles = places.map(([chain, link]) => chains.parts[chain]?.[link]);
  let calendar: unknown = null;
  for (const title of titles) {
    let part: unknown = title;
    while (part !== null && part !== undefined && !month.every((day) => holds(part, day)))
      part = around(part);
    if (part === null || part === undefined || holds(part, box)) continue;
    if (calendar === null || holds(calendar, part)) calendar = part;
  }
  if (calendar === null) return null;
  const sees = (part: unknown) =>
    call("Element", "checkVisibility", part, { visibilityProperty: true }) === true;
  const inputs = inside(calendar, "select, input, textarea, [contenteditable]");
  if (inputs.some((one) => sees(one) && !fields.fields.includes(one))) return null;
  // How many parts stand around one day alone, as the "td" around a "span" does.
  const alone = (part: unknown) => month.filter((day) => holds(part, day)).length === 1;
  let deep = 0;
  for (let part = month[14]; part !== calendar && alone(part); part = around(part)) deep += 1;
  const cells = new Map<unknown, Set<string>>();
  for (const day of month) {
    let part: unknown = day;
    for (let step = 0; step < deep; step += 1) {
      const row = around(part);
      cells.set(row, (cells.get(row) ?? new Set()).add(kind(part)));
      part = row;
    }
  }
  const outer = around(calendar);
  const wide = outer === null || outer === undefined || holds(outer, box) ? [] : inside(outer, "*");
  const scope = wide.length > 0 && wide.length <= 1000 ? outer : calendar;
  const left = new Set<unknown>([calendar]);
  const parts = (scope === outer ? wide : inside(calendar, "*")).filter((part) => {
    const row = around(part);
    const isCell = cells.get(row)?.has(kind(part)) === true && holds(calendar, part);
    if (isCell || (row !== calendar && left.has(row))) left.add(part);
    return !left.has(part);
  });
  return state.unread || parts.length > 400 ? null : { calendar, scope, parts, titles };
}

/** The parts of a calendar, what each says, and the HTML they stand in as that was read. */
export interface Near {
  readonly parts: readonly unknown[];
  readonly read: readonly Piece[];
  readonly scope: unknown;
  readonly html: string;
}

/** Reads each part of `found` for the proof of its arrows (calendar-proof.ts). */
export function readParts(found: Found | null, kit: Kit): Near {
  const { call, labelledBy, listOf, state } = kit;
  const none = { parts: [], read: [], scope: null, html: "" };
  if (found === null) return none;
  const { calendar, scope, parts, titles } = found;
  const holds = (part: unknown, node: unknown) => call("Node", "contains", part, node) === true;
  const is = (part: unknown, what: string) => call("Element", "matches", part, what) === true;
  const has = (part: unknown, names: RegExp): string =>
    listOf(call("Element", "getAttributeNames", part))
      .filter((name) => names.test(String(name)))
      .map((name) => String(call("Element", "getAttribute", part, name)))
      .join(" ");
  const textIn = (part: unknown): string => {
    // A field stands in no arrow, whatever it holds.
    if (is(part, "select, input, textarea, [contenteditable]"))
      return is(part, "input")
        ? `field ${String(call("HTMLInputElement", "value", part))}`
        : "field";
    return listOf(call("Node", "childNodes", part))
      .filter((node) => call("Node", "nodeType", node) === 3)
      .map((node) => String(call("Node", "nodeValue", node)))
      .join(" ");
  };
  const buttons =
    'button, a, summary, input:is([type="button" i], [type="submit" i], [type="reset" i], [type="image" i]), [role~="button" i], [role~="link" i]';
  const places = new Map(parts.map((part, place) => [part, place]));
  const read = parts.map((part): Piece => {
    const labels = labelledBy(part).map((one) => String(call("Node", "textContent", one)));
    return {
      around: places.get(call("Node", "parentElement", part)) ?? -1,
      text: textIn(part),
      names: [has(part, /^(?:aria-label|title|alt)$/), ...labels].join(" "),
      marks: has(part, /^(?:class|id|name|data-.*)$/),
      presses: is(part, buttons),
      shows: call("Element", "checkVisibility", part, { visibilityProperty: true }) === true,
      titled: titles.some((title) => holds(part, title)),
      beside: !holds(calendar, part),
    };
  });
  const html = String(call("Element", "innerHTML", scope));
  return state.unread ? none : { parts, read, scope, html };
}

/**
 * The column of its week in which the first day stands, from 0 in the direction the page writes, or
 * null where the days stand in no seven columns.
 */
export function firstColumn(numbers: Numbers, { kit: { call }, at }: { kit: Kit; at: number }) {
  const middle = (cell: unknown) => {
    const box = call("Element", "getBoundingClientRect", cell);
    const size = (name: string) => Number(call("DOMRectReadOnly", name, box));
    return { x: size("x") + size("width") / 2, y: size("y") + size("height") / 2 };
  };
  const days = numbers.cells.slice(at, at + 14).map(middle);
  const [week, next] = [days.slice(0, 7), days.slice(7)];
  if (!week.every(({ x }, day) => Math.abs(x - (next[day]?.x ?? NaN)) < 3)) return null;
  const across = week.map(({ x }) => x).toSorted((one, other) => one - other);
  if (across.some((x, column) => column > 0 && x - (across[column - 1] ?? NaN) < 3)) return null;
  const pair = week.findIndex(({ y }, day) => Math.abs(y - (week[day + 1]?.y ?? NaN)) < 3);
  const [one, after] = [week[pair], week[pair + 1]];
  const [first] = week;
  if (one === undefined || after === undefined || first === undefined) return null;
  const way = after.x > one.x ? 1 : -1;
  return week.filter(({ x }) => way * x < way * first.x - 1).length;
}

/** What proves that a part is still the one that was read: its calendar as it was, or its day. */
export type Proof = { readonly near: Near } | { readonly day: string };

/**
 * Presses `part` by a plain event, or by the mouse's button, which some calendars hear alone, and
 * gives whether it did. Nothing is pressed that is off or hidden, that is a link, a label or a button
 * that sends its form, or that is another than the one that was read by now. An arrow may stand in
 * none of these either. No browser acts on a script's own press by itself.
 */
export function pressPart(
  part: unknown,
  { kit: { call }, button, proof }: { kit: Kit; button: boolean; proof: Proof },
): boolean {
  const is = (what: string) => call("Element", "matches", part, what) !== false;
  const standsIn = (what: string) => call("Element", "closest", part, what) !== null;
  const sends = 'button:not([type="button" i]), input:not([type="button" i])';
  if (call("Element", "checkVisibility", part, { visibilityProperty: true }) !== true) return false;
  if (standsIn(':disabled, [aria-disabled="true" i], [inert]')) return false;
  const doc = call("Node", "ownerDocument", part);
  if ("near" in proof) {
    const { scope, html } = proof.near;
    if (call("Element", "innerHTML", scope) !== html) return false;
    if (standsIn(`:any-link, label, summary, ${sends}`)) return false;
  } else {
    if (is(`a, area, label, ${sends}`)) return false;
    const texts = call("Document", "createTreeWalker", doc, part, 4);
    const shows = () => {
      for (let steps = 0; steps < 50; steps += 1) {
        const text = call("TreeWalker", "nextNode", texts);
        if (text === null || text === undefined) return false;
        if (String(call("Node", "nodeValue", text)).trim() === proof.day) return true;
      }
      return false;
    };
    if (!shows()) return false;
  }
  const mouse: unknown = Reflect.get(globalThis, "MouseEvent");
  const shared = { bubbles: true, composed: true, cancelable: true };
  const send = (event: unknown, on: unknown) => call("EventTarget", "dispatchEvent", on, event);
  if (!button) {
    send(new Event("click", shared), part);
    return true;
  }
  if (typeof mouse !== "function") return false;
  const by = (type: string, buttons: number): unknown =>
    Reflect.construct(mouse, [type, { ...shared, button: 0, buttons }]);
  send(by("mousedown", 1), part);
  // A part that went with the press hears no more, and its page still hears the end of it.
  send(by("mouseup", 0), call("Node", "isConnected", part) === true ? part : doc);
  return true;
}
