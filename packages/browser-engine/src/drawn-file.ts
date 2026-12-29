// What a person sees where a file field stands: a page often lays a see-through one over a button,
// so a file put in it can do what that button says (ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { behindOnPage, type Box, groundOnPage, hiddenOnPage, type Place } from "./ground.ts";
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
  const styleOf = (element: unknown, name: string, pseudo?: string): string => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const styles: unknown =
      typeof computed === "function"
        ? Reflect.apply(computed, globalThis, [element, pseudo])
        : undefined;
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
  const shown = { x, y, toX, toY };
  return { roots, isThere, around, shown, middle: [midX, midY], boxOf, outOf, styleOf };
}

interface Drawn {
  readonly kit: Kit;
  readonly place: Place;
  readonly css: Css;
  readonly isHidden: (element: unknown) => boolean;
  readonly valued: string;
  readonly most: number;
  /** Whether what can't be judged there leaves the words unread, or counts for nothing. */
  readonly strict: boolean;
  /** Whether the words on `field` itself count, as those of a button do. */
  readonly own: boolean;
}

/** The words of what the page draws at `field`, or null when it kept them from being read. */
function wordsOnPage(
  field: unknown,
  { kit, place, css, isHidden, valued, most, strict, own }: Drawn,
): unknown[] | null {
  const { call, listOf, state } = kit;
  const seen = { opacityProperty: true, visibilityProperty: true };
  const isIn = (element: unknown) => call("Node", "contains", field, element) === true;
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
    if (place.around.has(element)) return words;
    const short = words.filter((one) => typeof one === "string" && one.split(/\s+/).length <= most);
    // Nor can what stands in a shadow root or a frame of its own.
    const hides =
      (call("Element", "shadowRoot", element) ?? null) !== null ||
      call("Element", "matches", element, "iframe, object, embed") === true;
    const long = words.some((one) => typeof one === "string" && !short.includes(one));
    state.unread ||= strict ? hides || long : long && isIn(element);
    return short;
  };
  const words = place.roots
    .flatMap((root) => {
      const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
      return listOf(call(kind, "querySelectorAll", root, "*"));
    })
    // What stands inside a control is its own, and is read as a whole. A file field holds nothing.
    .filter((each) => (isIn(each) ? own : place.isThere(each)))
    .filter((each) => call("Element", "checkVisibility", each, seen) === true && !isHidden(each))
    .flatMap(wordsOf);
  return state.unread ? null : words.filter((each) => typeof each === "string");
}

interface Look {
  readonly strict?: boolean;
  readonly own?: boolean;
  readonly mayMove?: () => void;
}

/**
 * The words of what the page draws under, over and around `field`, a file field a person can see or
 * could, no further than the field reaches, and nothing behind the ground it lies on. `unread` when
 * the page kept them from the guard. A text too long for a button's, a shadow root and a frame count
 * for nothing there, or leave them `unread` when `strict`. With `own`, `field` is a button and its own
 * words count too. `mayMove` throws where the page may not scroll to the field.
 */
export async function drawnAtFile(
  field: ElementHandle,
  { strict = false, own = false, mayMove }: Look = {},
): Promise<readonly string[] | "unread"> {
  const kit = await field.evaluateHandle(kitOnPage);
  const held: { dispose(): Promise<void> }[] = [kit];
  try {
    mayMove?.();
    const place = await field.evaluateHandle(placeOnPage, { kit, edge: EDGE_PX, button: BUTTON });
    held.push(place);
    const ground = await field.evaluateHandle(groundOnPage, { kit, place });
    held.push(ground);
    const behind = await field.evaluateHandle(behindOnPage, { kit, place, ground });
    held.push(behind);
    const isHidden = await field.evaluateHandle(hiddenOnPage, { kit, place, ground, behind });
    held.push(isHidden);
    const css = await field.evaluateHandle(cssOnPage, kit);
    held.push(css);
    const asked = { kit, place, css, isHidden, valued: VALUED, most: MOST_WORDS, strict, own };
    return readWords(await field.evaluate(wordsOnPage, asked)) ?? "unread";
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}
