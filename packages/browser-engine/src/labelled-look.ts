// What a page shows the person of its elements, and in which words, as the search for the controls
// it hides asks (labelled-page.ts). Each function runs in the page, so it calls nothing outside.
import type { Kit } from "./written.ts";

/** The elements of a page, and how they stand. */
export interface Elements {
  /** Every element of the page in its order, into open shadow roots. */
  readonly all: readonly unknown[];
  readonly is: (element: unknown, selector: string) => boolean;
  /** `element` and each element around it, the nearest first, out of shadow roots. */
  readonly around: (element: unknown) => readonly unknown[];
}

/** The place of an element on the screen, and its size. */
type Box = Record<"x" | "y" | "width" | "height", number>;

/** Where a page puts its elements, and by which styles. */
export interface Boxes extends Elements {
  readonly style: (element: unknown, name: string) => string;
  readonly boxOf: (element: unknown) => Box;
  readonly partOf: (element: unknown) => Part;
}

/** What an element does to those it holds: where they stand, and whether they show. */
interface Part {
  readonly box: Box;
  /** How far it is scrolled. */
  readonly x: number;
  readonly y: number;
  /** Whether a person can scroll it sideways, and whether it starts at the other side. */
  readonly scrolls: boolean;
  readonly rtl: boolean;
  readonly fixed: boolean;
  readonly clips: boolean;
}

/** How a page shows its elements. */
export interface Look extends Elements {
  readonly style: (element: unknown, name: string) => string;
  /** Whether `element` takes room on the page, seen through or not. */
  readonly laid: (element: unknown) => boolean;
  /** Whether Playwright's tree holds the input `element`, which it gives no ref. */
  readonly inTree: (element: unknown) => boolean;
  /** Whether a person can see `element`, on the page as far as it scrolls. */
  readonly drawn: (element: unknown) => boolean;
  readonly takesPress: (element: unknown) => boolean;
}

/**
 * The words a person sees in `from`, up to the element `until` when it is given. All the words of an
 * element are read once.
 */
export type Words = (from: unknown, until?: unknown) => string;

export function elementsOnPage(kit: Kit): Elements {
  const { call, listOf } = kit;
  const is = (element: unknown, selector: string) =>
    call("Element", "matches", element, selector) === true;
  const within = (root: unknown, kind: string): unknown[] =>
    listOf(call(kind, "querySelectorAll", root, "*")).flatMap((each) => {
      const shadow = call("Element", "shadowRoot", each) ?? null;
      return shadow === null ? [each] : [each, ...within(shadow, "DocumentFragment")];
    });
  const up = (element: unknown): unknown => {
    const parent =
      call("Element", "assignedSlot", element) ?? call("Node", "parentElement", element) ?? null;
    if (parent !== null) return parent;
    const root = call("Node", "getRootNode", element);
    const whole = call("Node", "getRootNode", element, { composed: true });
    return root === whole ? null : (call("ShadowRoot", "host", root) ?? null);
  };
  // Each element's own are kept, as a page of many choices is asked for the same ones often.
  const chains = new Map<unknown, readonly unknown[]>();
  const around = (element: unknown): readonly unknown[] => {
    const known = chains.get(element);
    if (known !== undefined) return known;
    const found: unknown[] = [];
    for (let at = element; at !== null && found.length < 1000; at = up(at)) found.push(at);
    chains.set(element, found);
    return found;
  };
  return { all: within(Reflect.get(globalThis, "document"), "Document"), is, around };
}

export function boxesOnPage({ kit, elements }: { kit: Kit; elements: Elements }): Boxes {
  const { call } = kit;
  const { is } = elements;
  const style = (element: unknown, name: string): string => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const styles: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [element]) : undefined;
    return String(call("CSSStyleDeclaration", "getPropertyValue", styles, name));
  };
  const boxOf = (element: unknown): Box => {
    const box = call("Element", "getBoundingClientRect", element);
    const [x = 0, y = 0, width = 0, height = 0] = ["x", "y", "width", "height"].map((name) =>
      typeof box === "object" && box !== null ? Number(Reflect.get(box, name)) : 0,
    );
    return { x, y, width, height };
  };
  // Each is read once, as many elements stand in the same ones.
  const parts = new Map<unknown, Part>();
  const partOf = (element: unknown): Part => {
    const known = parts.get(element);
    if (known !== undefined) return known;
    // The page's own two scroll as the window does, whatever they say.
    const overflow = is(element, "html, body") ? "visible" : style(element, "overflow-x");
    const part = {
      box: boxOf(element),
      x: Number(call("Element", "scrollLeft", element)),
      y: Number(call("Element", "scrollTop", element)),
      scrolls: ["auto", "scroll"].includes(overflow),
      rtl: style(element, "direction") === "rtl",
      fixed: style(element, "position") === "fixed",
      clips: overflow !== "visible" && style(element, "display") !== "inline",
    };
    parts.set(element, part);
    return part;
  };
  return { ...elements, style, boxOf, partOf };
}

export function lookOnPage({ kit, boxes }: { kit: Kit; boxes: Boxes }): Look {
  const { all, is, around, style, boxOf, partOf } = boxes;
  const shows = (element: unknown, asked: Record<string, boolean>) =>
    kit.call("Element", "checkVisibility", element, asked) === true;
  const laid = (element: unknown): boolean => {
    const { width, height } = boxOf(element);
    return shows(element, { visibilityProperty: true }) && width > 0 && height > 0;
  };
  // It leaves out one with no room that the page keeps from readers, and one that is no control to
  // them and cannot be used (Playwright 1.66).
  const inTree = (element: unknown): boolean => {
    const silent = around(element).some((each) => is(each, '[aria-hidden="true" i]'));
    const none = is(element, ':disabled:is([role="none" i], [role="presentation" i])');
    return !none && (silent ? laid(element) : shows(element, { visibilityProperty: true }));
  };
  // Less than this in one direction holds no word a person can read.
  const LEAST = 4;
  const small = ({ width, height }: Box) => width < LEAST || height < LEAST;
  const body = kit.call("Document", "body", Reflect.get(globalThis, "document"));
  const [screen = 0, low = 0] = ["innerWidth", "innerHeight"].map((name) =>
    Number(Reflect.get(globalThis, name)),
  );
  // A page scrolls away from the side it starts at, and what stands a screen past the window, or
  // before that side, is there for no one.
  const onPage = ({ x, y, width, height }: Box, fixed: boolean): boolean => {
    const more = fixed ? 0 : screen;
    const [from, to] = partOf(body).rtl ? [-more, screen] : [0, screen + more];
    return x + width > from && x < to && y + height > 0 && !(fixed && y >= low);
  };
  // Words moved off the page, or into a box of no size, are there for no one who looks at it.
  const drawn = (element: unknown): boolean => {
    let [box, { fixed }] = [boxOf(element), partOf(element)];
    if (!shows(element, { opacityProperty: true, visibilityProperty: true }) || small(box))
      return false;
    for (const each of around(element).slice(1)) {
      const part = partOf(each);
      if (part.clips && small(part.box)) return false;
      // What is fixed in its place moves with nothing around it.
      if (fixed) continue;
      box = { ...box, x: box.x + part.x, y: box.y + part.y };
      const [start, down] = [box.x - part.box.x, box.y - part.box.y];
      const reached = part.rtl ? start < part.box.width : start + box.width > 0;
      if (part.scrolls && !(reached && down + box.height > 0)) return false;
      if (part.scrolls) ({ box } = part);
      ({ fixed } = part);
    }
    return onPage(box, fixed);
  };
  const takesPress = (element: unknown) => style(element, "pointer-events") !== "none";
  return { all, is, around, style, laid, inTree, drawn, takesPress };
}

export function wordsOnPage({ kit, look }: { kit: Kit; look: Look }): Words {
  const { call, listOf, charge, state } = kit;
  const silent = "script, style, template, noscript, input, select, textarea, option";
  const shows = (element: unknown) =>
    look.style(element, "display") === "contents" ||
    call("Element", "checkVisibility", element, {
      opacityProperty: true,
      visibilityProperty: true,
    }) === true;
  const inside = (element: unknown): unknown[] => {
    const shadow = call("Element", "shadowRoot", element) ?? null;
    if (shadow !== null) return listOf(call("Node", "childNodes", shadow));
    const given = look.is(element, "slot")
      ? listOf(call("HTMLSlotElement", "assignedNodes", element))
      : [];
    return given.length > 0 ? given : listOf(call("Node", "childNodes", element));
  };
  const partsOf = (node: unknown): unknown[] => {
    const type = call("Node", "nodeType", node);
    if (type === 3) return [String(call("Node", "nodeValue", node))];
    if (type !== 1 || look.is(node, silent) || !shows(node)) return [];
    const gap = look.style(node, "display") === "inline" ? "" : " ";
    return [gap, ...inside(node), gap];
  };
  const known = new Map<unknown, string>();
  const read: Words = (from, until) => {
    const said: string[] = [];
    const stack: unknown[] = [from];
    while (stack.length > 0 && !state.unread) {
      const node = stack.pop();
      if (until !== undefined && node === until) break;
      // The blanks a page is laid out with are no words, and take no time.
      const part = typeof node === "string" ? node.replaceAll(/\s+/g, " ") : undefined;
      charge(part?.length ?? 1);
      if (part === undefined) stack.push(...partsOf(node).toReversed());
      else said.push(part);
    }
    return said.join("").replaceAll(/\s+/g, " ").trim();
  };
  return (from, until) => {
    if (until !== undefined) return read(from, until);
    const words = known.get(from) ?? read(from);
    known.set(from, words);
    return words;
  };
}
