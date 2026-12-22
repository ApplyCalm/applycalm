// What a person sees where a file field stands: a page often lays a see-through one over a button,
// so a file put in it can do what that button says (ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

// A button's edge around the field that lies on it.
const EDGE_PX = 8;
const BUTTON = 'button, [role="button" i]';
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
  readonly styleOf: (element: unknown, name: string, pseudo?: string) => string;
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
  const styleOf = (element: unknown, name: string, pseudo?: string): string => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    if (typeof computed !== "function") return "";
    const styles: unknown = Reflect.apply(computed, globalThis, [element, pseudo]);
    return String(call("CSSStyleDeclaration", "getPropertyValue", styles, name));
  };
  const roots: unknown[] = [];
  // The element around another as the page shows them, out of a shadow root too.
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
  return { roots, isThere, styleOf };
}

/** The words of what the page draws at `field`, or null when it kept them from being read. */
function wordsOnPage(
  field: unknown,
  { kit, place, valued }: { readonly kit: Kit; readonly place: Place; readonly valued: string },
): unknown[] | null {
  const { call, listOf, state } = kit;
  const seen = { opacityProperty: true, visibilityProperty: true };
  const wordsOf = (element: unknown): unknown[] => {
    const html = call("Element", "namespaceURI", element) === "http://www.w3.org/1999/xhtml";
    const isValued = call("Element", "matches", element, valued) === true;
    return [
      html ? call("HTMLElement", "innerText", element) : call("Node", "textContent", element),
      isValued ? call("HTMLInputElement", "value", element) : "",
      ...["aria-label", "alt", "title"].map((one) => call("Element", "getAttribute", element, one)),
      ...["::before", "::after"].map((one) => place.styleOf(element, "content", one)),
    ];
  };
  const words = place.roots
    .flatMap((root) => {
      const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
      return listOf(call(kind, "querySelectorAll", root, "*"));
    })
    .filter((each) => each !== field && place.isThere(each))
    .filter((each) => call("Element", "checkVisibility", each, seen) === true)
    .flatMap(wordsOf);
  return state.unread ? null : words.filter((each) => typeof each === "string");
}

/**
 * The words of what the page draws under, over and around `field`, a file field a person can see or
 * could, no further than the field reaches. `unread` when the page kept them from the guard.
 */
export async function drawnAtFile(field: ElementHandle): Promise<readonly string[] | "unread"> {
  const kit = await field.evaluateHandle(kitOnPage);
  try {
    const place = await field.evaluateHandle(placeOnPage, { kit, edge: EDGE_PX, button: BUTTON });
    try {
      const words = await field.evaluate(wordsOnPage, { kit, place, valued: VALUED });
      return readWords(words) ?? "unread";
    } finally {
      await place.dispose();
    }
  } finally {
    await kit.dispose();
  }
}
