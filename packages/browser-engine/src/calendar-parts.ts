// Reads the title and the other parts of a calendar that no lists turn, and presses an arrow or a day
// in it. Each function runs inside Chromium, for calendar.ts and calendar-turning.ts, and reads the
// page through the browser's own prototypes. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { Fields, Numbers } from "./calendar-page.ts";
import type { Piece } from "./calendar-proof.ts";
import type { Place } from "./calendar-title.ts";
import type { Kit } from "./written.ts";

/** What the functions below share in the page. */
export interface Reader {
  readonly kit: Kit;
  readonly holds: (part: unknown, node: unknown) => boolean;
  readonly around: (part: unknown) => unknown;
  readonly is: (part: unknown, what: string) => boolean;
  readonly sees: (part: unknown) => boolean;
  /** What a part has of a CSS property once the page's styles are applied. */
  readonly styleOf: (part: unknown, name: string) => unknown;
  /** The words that stand in a part and in none of its parts. */
  readonly textIn: (part: unknown) => string;
  /** What a box holds, or the option a list shows, and nothing for another part. */
  readonly valueIn: (part: unknown) => string | undefined;
  /** The HTML of a part, and what its boxes hold, which tells whether anything on or in it changed. */
  readonly stateOf: (part: unknown) => string;
}

/** Makes the `Reader` of a page. */
export function readerOnPage(_: unknown, kit: Kit): Reader {
  const { call, listOf } = kit;
  const kind = (node: unknown) => String(call("Node", "nodeName", node)).toUpperCase();
  const styleOf = (part: unknown, name: string) => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const style: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [part]) : undefined;
    return call("CSSStyleDeclaration", "getPropertyValue", style, name);
  };
  const textIn = (part: unknown) =>
    listOf(call("Node", "childNodes", part))
      .filter((node) => call("Node", "nodeType", node) === 3)
      .map((node) => String(call("Node", "nodeValue", node)))
      .join(" ");
  // A part with `display: contents` has no box of its own, and is drawn where the part around it is.
  // A person sees it only by its words or by what shows in it.
  const isDrawn = (part: unknown): boolean =>
    call("Element", "checkVisibility", part) === true ||
    (part !== null &&
      part !== undefined &&
      styleOf(part, "display") === "contents" &&
      isDrawn(call("Node", "parentElement", part)));
  const sees = (part: unknown): boolean => {
    if (call("Element", "checkVisibility", part, { visibilityProperty: true }) === true)
      return true;
    if (!isDrawn(part) || styleOf(part, "display") !== "contents") return false;
    const says = textIn(part).trim() !== "" && styleOf(part, "visibility") === "visible";
    return says || listOf(call("Element", "children", part)).some(sees);
  };
  const valueIn = (part: unknown) => {
    if (kind(part) === "INPUT") return String(call("HTMLInputElement", "value", part));
    if (kind(part) !== "SELECT") return undefined;
    const shown = listOf(call("HTMLSelectElement", "selectedOptions", part));
    return shown.map((one) => String(call("HTMLOptionElement", "text", one))).join(" ");
  };
  return {
    kit,
    holds: (part, node) => call("Node", "contains", part, node) === true,
    around: (part) => call("Node", "parentElement", part),
    is: (part, what) => call("Element", "matches", part, what) === true,
    sees,
    styleOf,
    textIn,
    valueIn,
    stateOf: (part) =>
      [
        call("Element", "outerHTML", part),
        ...listOf(call("Element", "querySelectorAll", part, "input, select")).map(valueIn),
      ].join("\n"),
  };
}

/** One month of days as its page drew it. */
export interface DaysOn {
  readonly reader: Reader;
  readonly numbers: Numbers;
  /** Where its first day stands in the cells of `numbers`, and how many they are. */
  readonly at: number;
  readonly days: number;
}

/** The parts that show a year, each with the parts around it, what a person reads in each, and its state. */
export interface Chains {
  readonly parts: readonly (readonly unknown[])[];
  readonly said: readonly (readonly string[])[];
  readonly states: readonly (readonly string[])[];
}

/** The parts around `box`'s calendar that may be its title. Each holds a year and none of its days. */
export function yearChains(box: unknown, { reader, numbers, at, days }: DaysOn): Chains {
  const { kit, holds, around, sees, stateOf, valueIn } = reader;
  const { call, charge, state } = kit;
  const month = numbers.cells.slice(at, at + days);
  let whole = month[0];
  for (let steps = 0; steps < 32; steps += 1) {
    const outer = around(whole);
    if (outer === null || outer === undefined || holds(outer, box)) break;
    whole = outer;
  }
  const saidIn = (part: unknown): string => {
    const words: string[] = [valueIn(part) ?? ""];
    const doc = call("Node", "ownerDocument", box);
    const walker = call("Document", "createTreeWalker", doc, part, 5);
    while (!state.unread) {
      const node = call("TreeWalker", "nextNode", walker);
      if (node === null || node === undefined) break;
      charge(1);
      const isText = call("Node", "nodeType", node) === 3;
      const shown = isText ? around(node) : node;
      // The words of a list's options are read with the list.
      if (!sees(shown) || call("Element", "closest", shown, "option") !== null) continue;
      words.push(isText ? String(call("Node", "nodeValue", node)) : (valueIn(node) ?? ""));
    }
    return words.join(" ").replaceAll(/\s+/g, " ");
  };
  const isYear = (field: unknown) => /^\s*\p{Nd}{4}\s*$/u.test(valueIn(field) ?? "");
  const spots = [...numbers.years, ...numbers.fields.filter(isYear)];
  const found = spots
    .filter((one) => holds(whole, one))
    .map((spot) => {
      const links: { part: unknown; said: string; state: string }[] = [];
      let part: unknown = spot;
      while (links.length < 6 && part !== whole && !month.some((day) => holds(part, day))) {
        const said = saidIn(part);
        // A part with more words is no title, and none around it is.
        if (said.length > 100) break;
        links.push({ part, said, state: stateOf(part) });
        part = around(part);
      }
      return links;
    });
  return {
    parts: state.unread ? [] : found.map((links) => links.map((one) => one.part)),
    said: state.unread ? [] : found.map((links) => links.map((one) => one.said)),
    states: state.unread ? [] : found.map((links) => links.map((one) => one.state)),
  };
}

/** What a calendar was read from: its days, the fields and the title around them, and what stood before. */
export interface Asked {
  readonly days: DaysOn;
  readonly fields: Fields;
  readonly chains: Chains;
  /** Where the title stands in `chains`, once for each year that is part of it. */
  readonly places: readonly Place[];
  /** What the page showed before the box had the focus. */
  readonly before: Numbers;
}

/** A calendar on its page: the smallest part that holds its title and all its days. */
export interface Found {
  readonly calendar: unknown;
  /** The calendar, or the part around it when that is small and does not hold the box. */
  readonly scope: unknown;
  /** The smallest part that holds all the days. */
  readonly grid: unknown;
  /** `scope` and the parts in it, in the page's order, less those that say only the number of a day. */
  readonly parts: readonly unknown[];
  readonly titles: readonly unknown[];
}

/**
 * The calendar with that title. None is given that stands in a link, a button or a label, that holds
 * a field `fields` does not know as its own, or that has more parts than a person's calendar.
 */
export function calendarAround(
  box: unknown,
  { days: { reader, numbers, at, days }, fields, chains, places }: Asked,
): Found | null {
  const { kit, holds, around, sees } = reader;
  const { call, listOf, state } = kit;
  const month = numbers.cells.slice(at, at + days);
  /** The smallest part around `from` that holds all the days, unless it holds the box as well. */
  const widened = (from: unknown): unknown => {
    let part = from ?? null;
    while (part !== null && !month.every((day) => holds(part, day))) part = around(part) ?? null;
    return holds(part, box) ? null : part;
  };
  const titles = places.map(([chain, link]) => chains.parts[chain]?.[link]);
  const [first, ...others] = titles.map(widened).filter((part) => part !== null);
  const calendar = others.reduce((one, part) => (holds(one, part) ? part : one), first) ?? null;
  const pressed = 'a, button, summary, label, [role~="button" i], [role~="link" i]';
  if (calendar === null || call("Element", "closest", calendar, pressed) !== null) return null;
  const inside = (part: unknown, what: string) => call("Element", "querySelectorAll", part, what);
  const inputs = listOf(inside(calendar, "select, input, textarea, [contenteditable]"));
  if (inputs.some((one) => sees(one) && !fields.fields.includes(one))) return null;
  // The parts are counted before any of them is read.
  const isSmall = (part: unknown) => {
    const all = inside(part, "*");
    return typeof all === "object" && all !== null && Number(Reflect.get(all, "length")) <= 400;
  };
  if (!isSmall(calendar)) return null;
  const outer = around(calendar) ?? null;
  const scope = outer !== null && !holds(outer, box) && isSmall(outer) ? outer : calendar;
  const grid = widened(month[0]);
  const isDay = (part: unknown) =>
    part !== grid &&
    holds(grid, part) &&
    /^\s*\p{Nd}{1,2}\s*$/u.test(String(call("Node", "textContent", part)));
  const all = [scope, ...listOf(inside(scope, "*"))].filter((part) => !isDay(part));
  return state.unread ? null : { calendar, scope, grid, parts: all, titles };
}

/** The parts of a calendar, what each says, and the state they stand in as that was read. */
export interface Near {
  readonly parts: readonly unknown[];
  readonly read: readonly Piece[];
  /** The part whose `state` is what was read, or null where the calendar was not read. */
  readonly scope: unknown;
  readonly state: string;
}

/**
 * Reads each part of `found` for the proof of its arrows (calendar-proof.ts), and its state in the
 * same call, in which its title and its days still have to say what they said.
 */
export function readParts(
  found: Found | null,
  { days: { reader, numbers, at, days }, chains, places, before }: Asked,
): Near {
  const { kit, holds, around, is, sees, textIn, stateOf } = reader;
  const { call, labelledBy, listOf, state } = kit;
  const none = { parts: [], read: [], scope: null, state: "" };
  if (found === null) return none;
  const { calendar, scope, grid, parts, titles } = found;
  const isTitled = places.every(
    ([chain, link], title) => stateOf(titles[title]) === chains.states[chain]?.[link],
  );
  const saysDay = (cell: unknown, day: number) =>
    [textIn(cell), String(call("Node", "textContent", cell))].some(
      (said) => said.trim() === numbers.words[at + day],
    );
  if (!isTitled || !numbers.cells.slice(at, at + days).every(saysDay)) return none;
  const has = (part: unknown, names: RegExp): string =>
    listOf(call("Element", "getAttributeNames", part))
      .filter((name) => names.test(String(name)))
      .map((name) => String(call("Element", "getAttribute", part, name)))
      .join(" ");
  // An id that leads nowhere stands for a name that nobody knows, which no arrow has.
  const labels = (part: unknown) =>
    labelledBy(part).map((one) =>
      one === null || one === undefined ? "unknown" : String(call("Node", "textContent", one)),
    );
  const buttons =
    'button, a, summary, input:is([type="button" i], [type="submit" i], [type="reset" i], [type="image" i]), [role~="button" i], [role~="link" i]';
  const stood = new Set(before.buttons);
  const order = new Map(parts.map((part, place) => [part, place]));
  const placeAround = (part: unknown): number => {
    let outer = part === scope ? null : around(part);
    while (outer !== null && outer !== undefined && !order.has(outer)) outer = around(outer);
    return order.get(outer) ?? -1;
  };
  const read = parts.map((part): Piece => ({
    around: placeAround(part),
    // A field stands in no arrow, whatever it holds.
    text: is(part, "select, input, textarea, [contenteditable]") ? "field" : textIn(part),
    names: [has(part, /^(?:aria-label|title|alt)$/), ...labels(part)].join(" "),
    marks: has(part, /^(?:class|id|name|data-.*)$/),
    presses: is(part, buttons),
    shows: sees(part),
    stood: stood.has(part),
    inDays: holds(grid, part),
    titled: titles.some((title) => holds(part, title)),
    holder: part === scope || part === calendar,
    beside: part !== scope && !holds(calendar, part),
  }));
  return state.unread ? none : { parts, read, scope, state: stateOf(scope) };
}

/**
 * The column of its week in which the first day stands, from 0 in the direction the page writes, or
 * null where the days stand in no seven columns.
 */
export function firstColumn(numbers: Numbers, { reader, at }: { reader: Reader; at: number }) {
  const { call } = reader.kit;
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

/**
 * What has to hold as a part is pressed: it stands in its calendar, which is as it was read, its day
 * still shows, and the lists of its year and its month still stand there with these values and words.
 */
export interface Proof {
  readonly near?: Near | undefined;
  readonly day?: string | undefined;
  readonly lists?: readonly Shown[] | undefined;
}

/** A list or a box, and what it held and showed as it was read. */
interface Shown {
  readonly on: unknown;
  readonly value: string;
  readonly words: string;
}

/**
 * Presses `part` by a plain event, or by the mouse's button, which some calendars hear alone, and
 * gives whether it did. What `proof` asks is seen in the same call, so nothing is drawn in between.
 * Nothing is pressed that is off or hidden, or that is or stands in a link or a button that sends its
 * form. No browser acts on a script's own press by itself.
 */
export function pressPart(
  part: unknown,
  { reader, button, proof }: { reader: Reader; button: boolean; proof: Proof },
): boolean {
  const { kit, holds, is, sees, stateOf, valueIn } = reader;
  const { call } = kit;
  const { near, day, lists = [] } = proof;
  const isThere = () =>
    call("Node", "isConnected", part) === true && (near === undefined || holds(near.scope, part));
  const standsIn = (what: string) => call("Element", "closest", part, what) !== null;
  if (near !== undefined && (near.scope === null || stateOf(near.scope) !== near.state))
    return false;
  if (!isThere()) return false;
  const holdsIt = ({ on, value, words }: Shown) =>
    sees(on) &&
    valueIn(on) === words &&
    call(is(on, "select") ? "HTMLSelectElement" : "HTMLInputElement", "value", on) === value;
  if (!lists.every(holdsIt)) return false;
  if (!sees(part) || standsIn(':disabled, [aria-disabled="true" i], [inert]')) return false;
  const never = ':any-link, summary, button:not([type="button" i]), input:not([type="button" i])';
  if (standsIn(near === undefined ? never : `${never}, label`)) return false;
  const doc = call("Node", "ownerDocument", part);
  if (day !== undefined) {
    if (is(part, "a, area, label")) return false;
    const texts = call("Document", "createTreeWalker", doc, part, 4);
    const shows = () => {
      for (let steps = 0; steps < 50; steps += 1) {
        const text = call("TreeWalker", "nextNode", texts);
        if (text === null || text === undefined) return false;
        if (String(call("Node", "nodeValue", text)).trim() === day) return true;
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
  // A part that left its calendar with the press hears no more, and its page still hears the end of it.
  send(by("mouseup", 0), isThere() ? part : doc);
  return true;
}
