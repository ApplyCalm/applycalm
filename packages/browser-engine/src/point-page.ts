// What a frame is asked while the person points at it: which of its fields a point means, and what
// of the page shows a field. Nothing here presses, focuses or changes anything of the page.
import { Schema } from "effect";
import type { Kit } from "./written.ts";

/** A point of a frame's window, in the frame's own pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

// What the page's own code answers is parsed.
export const readHolder = Schema.decodeUnknownSync(
  Schema.NullOr(Schema.Struct({ holder: Schema.Int, x: Schema.Number, y: Schema.Number })),
);
export const readPlace = Schema.decodeUnknownSync(Schema.Int);

/** The tallest block whose words are taken for its one field's, about a question and its box. */
export const BLOCK_MOST = 200;

/** How the steps below read where things stand. */
export interface Layout {
  readonly rectOf: (element: unknown) => Point & { width: number; height: number };
  /** The element around another as the page draws them, out of a slot and a shadow root too. */
  readonly outOf: (element: unknown) => unknown;
  readonly is: (element: unknown, selector: string) => boolean;
  /** The innermost element drawn at a point of the window, and each one around it. */
  readonly pathAt: (at: Point) => unknown[];
}

/** Makes the steps' tools. It runs in the page, as each of them does. */
export function layoutOnPage({ call }: Kit): Layout {
  const rectOf = (element: unknown) => {
    const box = call("Element", "getBoundingClientRect", element);
    const [x = 0, y = 0, width = 0, height = 0] = ["x", "y", "width", "height"].map((name) =>
      typeof box === "object" && box !== null ? Number(Reflect.get(box, name)) : 0,
    );
    return { x, y, width, height };
  };
  const outOf = (element: unknown): unknown => {
    const slotted = call("Node", "nodeType", element) === 1;
    const slot = slotted ? (call("Element", "assignedSlot", element) ?? null) : null;
    if (slot !== null) return slot;
    const parent = call("Node", "parentNode", element) ?? null;
    if (parent === null || call("Node", "nodeType", parent) !== 11) return parent;
    return call("ShadowRoot", "host", parent) ?? null;
  };
  const is = (element: unknown, selector: string) =>
    call("Node", "nodeType", element) === 1 &&
    call("Element", "matches", element, selector) === true;
  const topAt = ({ x, y }: Point): unknown => {
    const page: unknown = Reflect.get(globalThis, "document");
    let top = call("Document", "elementFromPoint", page, x, y) ?? null;
    for (let inner = top; inner !== null;) {
      top = inner;
      const root = call("Element", "shadowRoot", top) ?? null;
      inner = root === null ? null : (call("ShadowRoot", "elementFromPoint", root, x, y) ?? null);
      if (inner === top) inner = null;
    }
    return top;
  };
  const pathAt = (at: Point) => {
    const path: unknown[] = [];
    for (let each = topAt(at); each !== null && path.length < 500; each = outOf(each))
      path.push(each);
    return path;
  };
  return { rectOf, outOf, is, pathAt };
}

interface Tools {
  readonly kit: Kit;
  readonly layout: Layout;
}

interface Asked extends Tools {
  /** Which of the fields are a button or a link, which only a point on them means. */
  readonly presses: readonly boolean[];
  readonly at: Point;
  readonly most: number;
}

/** The frame among `holders` drawn at the point `at`, and that point in the frame's own window. */
export function holderOnPage(
  holders: unknown[],
  { kit: { call }, layout: { pathAt, rectOf }, at }: Tools & { readonly at: Point },
): { holder: number; x: number; y: number } | null {
  const [top] = pathAt(at);
  const holder = holders.indexOf(top);
  if (holder === -1) return null;
  const { x, y, width, height } = rectOf(top);
  // A page can stretch a frame more one way than the other.
  const scaleOf = (drawn: number, name: string) => {
    const own = Number(call("HTMLElement", name, top));
    return own > 0 && drawn > 0 ? drawn / own : 1;
  };
  const [left = 0, over = 0] = ["clientLeft", "clientTop"].map((name) =>
    Number(call("Element", name, top)),
  );
  return {
    holder,
    x: (at.x - x) / scaleOf(width, "offsetWidth") - left,
    y: (at.y - y) / scaleOf(height, "offsetHeight") - over,
  };
}

/**
 * The place of the field the point `at` means: the one there, or the one its label or its question's
 * block is of. -1 when it means none, as in a block of several, and -2 once one of them has gone.
 */
export function fieldOnPage(fields: unknown[], asked: Asked): number {
  const { kit, layout, presses, at, most } = asked;
  const { call } = kit;
  const { rectOf, outOf, is, pathAt } = layout;
  if (fields.some((field) => call("Node", "isConnected", field) !== true)) return -2;
  const path = pathAt(at);
  // How far out from the point the first block stands that holds each field.
  const shared = fields.map((field) => {
    let each = field;
    for (let steps = 0; each !== null && steps < 500; steps += 1) {
      const place = path.indexOf(each);
      if (place !== -1) return place;
      each = outOf(each);
    }
    return Infinity;
  });
  const wordless = (place: number) => {
    const words = call("Node", "textContent", fields[place]);
    return typeof words === "string" && words.trim() === "";
  };
  let pressed = -1;
  for (const [out, each] of path.entries()) {
    const own = fields.indexOf(each);
    // A button with no words beside one field, as a list's arrow, is a part of that field.
    if (own !== -1 && presses[own] === true && wordless(own)) pressed = own;
    else if (own !== -1) return own;
    if (is(each, "html, body, main, form") || rectOf(each).height > most) break;
    const label = is(each, "label") ? call("HTMLLabelElement", "control", each) : null;
    const labelled = label === null ? -1 : fields.indexOf(label);
    if (labelled !== -1) return labelled;
    const inside = fields.flatMap((_, place) =>
      (shared[place] ?? Infinity) <= out && presses[place] !== true ? [place] : [],
    );
    if (inside.length > 1) break;
    if (inside[0] !== undefined) return inside[0];
  }
  return pressed;
}

/**
 * The element that shows the field at `place`: itself, or its label or the block around it when the
 * page hides it or draws it as a dot. Null once the page holds the field no more.
 */
export function shownOnPage(
  fields: unknown[],
  { kit, layout, place }: Tools & { readonly place: number },
): unknown {
  const { call, listOf } = kit;
  const { rectOf, outOf, is } = layout;
  const field = fields[place];
  if (call("Node", "isConnected", field) !== true) return null;
  const seen = { opacityProperty: true, visibilityProperty: true };
  const shows = (element: unknown): boolean => {
    const { width, height } = rectOf(element);
    const large = width >= 24 && height >= 14;
    return large && call("Element", "checkVisibility", element, seen) === true;
  };
  if (shows(field)) return field;
  const labels = is(field, "input") ? listOf(call("HTMLInputElement", "labels", field)) : [];
  const label = labels.find(shows);
  if (label !== undefined) return label;
  let around = outOf(field);
  for (let steps = 0; steps < 6 && around !== null && !is(around, "body"); steps += 1) {
    if (shows(around)) return around;
    around = outOf(around);
  }
  return field;
}

/** Scrolls `element` into view, as the person does with the wheel. It takes no focus. */
export function revealOnPage(element: unknown, { call }: Kit): void {
  const where = { block: "center", inline: "nearest", behavior: "instant" };
  call("Element", "scrollIntoView", element, where);
}
