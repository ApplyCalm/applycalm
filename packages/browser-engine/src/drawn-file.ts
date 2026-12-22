// What a person sees where a file field stands: a page often lays a see-through one over a button,
// so a file put in it can do what that button says (ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { type Css, cssOnPage, type Kit, kitOnPage } from "./written.ts";

// A button's edge around the field that lies on it.
const EDGE_PX = 8;
const BUTTON = 'button, [role="button" i]';
// More words than these are a page's text, and no button's, as for a control that takes a file.
const MOST_WORDS = 30;
// Buttons whose words are a value, which is no text of the page.
const VALUED = "input:is([type=submit i], [type=button i], [type=image i], [type=reset i])";

// What the page's own code answers is parsed.
const readWords = Schema.decodeUnknownSync(Schema.NullOr(Schema.Array(Schema.String)));

interface Box {
  readonly x: number;
  readonly y: number;
  /** Where it ends across the window, and down it. */
  readonly toX: number;
  readonly toY: number;
}

/** Where on the page a field stands. */
interface Place {
  /** The document and the shadow roots the field stands in. */
  readonly roots: readonly unknown[];
  /** Whether what the page draws of `element` is at the field. */
  readonly isThere: (element: unknown) => boolean;
  /** The elements around the field, from it outwards, and the middle of what shows of it. */
  readonly around: ReadonlySet<unknown>;
  readonly middle: readonly [number, number];
  /** The element around another as the page shows them, out of a shadow root too. */
  readonly outOf: (element: unknown) => unknown;
  readonly styleOf: (element: unknown, name: string) => string;
}

/** Finds where `field` shows, once it is in the middle of the window. */
function placeOnPage(
  field: unknown,
  { kit, edge, button }: { readonly kit: Kit; readonly edge: number; readonly button: string },
): Place {
  const { call, state } = kit;
  const boxOf = (element: unknown): Box => {
    const box = call("Element", "getBoundingClientRect", element);
    const [x = 0, y = 0, width = 0, height = 0] = ["x", "y", "width", "height"].map((name) =>
      typeof box === "object" && box !== null ? Number(Reflect.get(box, name)) : 0,
    );
    return { x, y, toX: x + width, toY: y + height };
  };
  const styleOf = (element: unknown, name: string): string => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const styles: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [element]) : undefined;
    // A page that keeps its style from being read keeps what it draws from the guard.
    state.unread ||= typeof styles !== "object" || styles === null;
    return String(call("CSSStyleDeclaration", "getPropertyValue", styles, name));
  };
  const roots: unknown[] = [];
  const outOf = (element: unknown): unknown => {
    const root = call("Node", "getRootNode", element);
    if (!roots.includes(root)) roots.push(root);
    const host = call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
    const slot = call("Element", "assignedSlot", element);
    return slot ?? call("Node", "parentElement", element) ?? host;
  };
  // A bar at an edge of the window lies over what is there, and not over the middle.
  call("Element", "scrollIntoView", field, { block: "center", behavior: "instant" });
  const around = new Set<unknown>();
  // A field far larger than its button is cut to it by an element around both.
  let { x, y, toX, toY } = boxOf(field);
  for (let at = outOf(field); at !== null && at !== undefined && !state.unread; at = outOf(at)) {
    around.add(at);
    if (styleOf(at, "overflow-x") === "visible") continue;
    const cut = boxOf(at);
    [x, y] = [Math.max(x, cut.x), Math.max(y, cut.y)];
    [toX, toY] = [Math.min(toX, cut.toX), Math.min(toY, cut.toY)];
  }
  const [midX, midY] = [(x + toX) / 2, (y + toY) / 2];
  // An element around the field is drawn there when it is no larger, as a row of the form is.
  const isThere = (element: unknown): boolean => {
    const box = boxOf(element);
    if (!around.has(element))
      return box.x < midX && midX < box.toX && box.y < midY && midY < box.toY;
    const over = [x - box.x, y - box.y, box.toX - toX, box.toY - toY];
    return over.every((one) => one <= edge) || call("Element", "matches", element, button) === true;
  };
  return { roots, isThere, around, middle: [midX, midY], outOf, styleOf };
}

/**
 * Tells what the ground of the field hides, as a dialog hides the page behind it: the first element
 * around the field that nothing shows through. Without one, nothing is hidden.
 */
function hiddenOnPage(
  _field: unknown,
  { kit, place }: { readonly kit: Kit; readonly place: Place },
): (element: unknown) => boolean {
  const { call, listOf, state } = kit;
  const { roots, around, middle, outOf, styleOf } = place;
  const outwards = [...around];
  const plain = { opacity: "1", filter: "none", "mask-image": "none", "mix-blend-mode": "normal" };
  const isPlain = (one: unknown) =>
    Object.entries(plain).every(([name, value]) => styleOf(one, name) === value);
  const start = outwards.findIndex((one, at) => {
    const colour = styleOf(one, "background-color");
    // A colour that lets some through has a fourth part, or is written with a slash.
    const solid = colour !== "" && !colour.startsWith("rgba(") && !colour.includes("/");
    const whole = styleOf(one, "background-clip") !== "text";
    return solid && whole && outwards.slice(at).every(isPlain);
  });
  if (start < 0) return () => false;
  const ground = outwards[start];
  // The ground, or in the page around its shadow root, what holds it.
  const holders = new Set(outwards.slice(start));
  const above = new Set(
    roots.flatMap((root) => {
      const kind = call("Node", "nodeType", root) === 11 ? "ShadowRoot" : "Document";
      const all = listOf(call(kind, "elementsFromPoint", root, ...middle));
      const at = all.findIndex((one) => holders.has(one));
      return at < 0 ? all : all.slice(0, at);
    }),
  );
  const isIn = (element: unknown): boolean => {
    let at = element;
    while (at !== ground && at !== null && at !== undefined && !state.unread) at = outOf(at);
    return at === ground;
  };
  // A point finds nothing that lets presses through, so such a drawing counts wherever it lies. A
  // page that turns off all a dialog lies over does so around them.
  const isDrawing = (element: unknown): boolean =>
    styleOf(element, "pointer-events") === "none" &&
    styleOf(outOf(element), "pointer-events") !== "none";
  return (element) =>
    !around.has(element) && !above.has(element) && !isIn(element) && !isDrawing(element);
}

interface Drawn {
  readonly kit: Kit;
  readonly place: Place;
  readonly css: Css;
  readonly isHidden: (element: unknown) => boolean;
  readonly valued: string;
  readonly most: number;
}

/** The words of what the page draws at `field`, or null when it kept them from being read. */
function wordsOnPage(
  field: unknown,
  { kit, place, css, isHidden, valued, most }: Drawn,
): unknown[] | null {
  const { call, listOf, state } = kit;
  const seen = { opacityProperty: true, visibilityProperty: true };
  // The browser writes Submit, in its own language, on a button of that type with no words.
  const valueOf = (button: unknown): unknown => {
    const value = call("HTMLInputElement", "value", button);
    const sends = ["submit", "image"].includes(String(call("HTMLInputElement", "type", button)));
    return value === "" && sends ? "Submit" : value;
  };
  const wordsOf = (element: unknown): unknown[] => {
    const html = call("Element", "namespaceURI", element) === "http://www.w3.org/1999/xhtml";
    const isValued = call("Element", "matches", element, valued) === true;
    const words = [
      html ? call("HTMLElement", "innerText", element) : call("Node", "textContent", element),
      isValued ? valueOf(element) : "",
      ...["aria-label", "alt", "title"].map((one) => call("Element", "getAttribute", element, one)),
      ...["::before", "::after"].map((one) => css(element, one).words),
    ];
    // What a large element holds just here is judged by itself.
    return place.around.has(element)
      ? words
      : words.filter((one) => typeof one === "string" && one.split(/\s+/).length <= most);
  };
  const words = place.roots
    .flatMap((root) => {
      const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
      return listOf(call(kind, "querySelectorAll", root, "*"));
    })
    .filter((each) => each !== field && place.isThere(each))
    .filter((each) => call("Element", "checkVisibility", each, seen) === true && !isHidden(each))
    .flatMap(wordsOf);
  return state.unread ? null : words.filter((each) => typeof each === "string");
}

/**
 * The words of what the page draws under, over and around `field`, a file field a person can see or
 * could, no further than the field reaches, and nothing behind the ground it lies on. `unread` when
 * the page kept them from the guard.
 */
export async function drawnAtFile(field: ElementHandle): Promise<readonly string[] | "unread"> {
  const kit = await field.evaluateHandle(kitOnPage);
  const held: { dispose(): Promise<void> }[] = [kit];
  try {
    const place = await field.evaluateHandle(placeOnPage, { kit, edge: EDGE_PX, button: BUTTON });
    held.push(place);
    const isHidden = await field.evaluateHandle(hiddenOnPage, { kit, place });
    held.push(isHidden);
    const css = await field.evaluateHandle(cssOnPage, kit);
    held.push(css);
    const asked = { kit, place, css, isHidden, valued: VALUED, most: MOST_WORDS };
    return readWords(await field.evaluate(wordsOnPage, asked)) ?? "unread";
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}
