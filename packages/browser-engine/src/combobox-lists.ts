// Reads a page's drawn lists as a person sees them, through open shadow roots and slots, for
// combobox.ts. It runs inside Chromium, on the kit of written.ts, whose methods come from the
// browser's prototypes and which says when the page kept something back. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

/** What the page functions of a list share. Each reads nothing once the page kept a part back. */
export interface Lists {
  readonly kit: Kit;
  /** Starts a new count of reads, as one list is read many times while it loads. */
  readonly again: () => void;
  readonly attribute: (element: unknown, name: string) => string;
  readonly roles: (element: unknown) => string[];
  /** What stands inside a node as the page shows it: a slot's nodes, a shadow root's or its own. */
  readonly inside: (node: unknown) => unknown[];
  readonly around: (node: unknown) => unknown;
  /** The roots of `node`, from its own out through each shadow root's host to the document. */
  readonly roots: (node: unknown) => unknown[];
  /** The element `id` names in the nearest of those roots that has one. */
  readonly named: (node: unknown, id: string) => unknown;
  readonly drawn: (element: unknown) => boolean;
  readonly visible: (element: unknown) => boolean;
  readonly words: (element: unknown) => string;
  /** The words of an option, or its label when it shows none. */
  readonly says: (option: unknown) => string;
  /** The options of a box, or the items of one whose parts say no role. */
  readonly options: (box: unknown) => unknown[];
}

/** The part of `Lists` that walks the page. */
type Walk = Omit<Lists, "visible" | "words" | "says" | "options">;

function walkOnPage(_: unknown, kit: Kit): Walk {
  const { call, listOf, charge, state } = kit;
  const isElement = (node: unknown) => call("Node", "nodeType", node) === 1;
  const attribute = (element: unknown, name: string): string => {
    const said = call("Element", "getAttribute", element, name);
    return typeof said === "string" ? said : "";
  };
  const hostOf = (node: unknown): unknown => {
    const root = call("Node", "getRootNode", node);
    const whole = call("Node", "getRootNode", node, { composed: true });
    return root === whole ? null : call("ShadowRoot", "host", root);
  };
  const drawn = (element: unknown): boolean => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    if (typeof computed !== "function" || !isElement(element)) return false;
    const style: unknown = Reflect.apply(computed, globalThis, [element]);
    if (typeof style !== "object" || style === null) return false;
    const hidden = ["hidden", "collapse"].includes(String(Reflect.get(style, "visibility")));
    return !hidden && Reflect.get(style, "display") !== "none";
  };
  const roots = (node: unknown): unknown[] => {
    const each: unknown[] = [];
    for (let at = node; at !== null && at !== undefined && !state.unread; at = hostOf(at)) {
      charge(1);
      each.push(call("Node", "getRootNode", at));
    }
    return each;
  };
  return {
    kit,
    again: () => {
      state.budget = 100_000;
    },
    attribute,
    roles: (element) => attribute(element, "role").toLowerCase().split(/\s+/).filter(Boolean),
    inside: (node) => {
      charge(1);
      if (!isElement(node)) return [];
      const html = call("Element", "namespaceURI", node) === "http://www.w3.org/1999/xhtml";
      const slot = html && call("Element", "localName", node) === "slot";
      const nodes = slot && call("HTMLSlotElement", "assignedNodes", node, { flatten: true });
      const given = listOf(nodes);
      if (given.length > 0) return given;
      return listOf(call("Node", "childNodes", call("Element", "shadowRoot", node) ?? node));
    },
    around: (node) =>
      call("Element", "assignedSlot", node) ?? call("Node", "parentElement", node) ?? hostOf(node),
    roots,
    named: (node, id) =>
      roots(node)
        .map((root) => {
          const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
          return call(kind, "getElementById", root, id);
        })
        .find((found) => found !== null && found !== undefined),
    drawn,
  };
}

function listsOnPage(_: unknown, walk: Walk): Lists {
  const { kit, attribute, roles, inside, drawn } = walk;
  const { call } = kit;
  const tag = (node: unknown) => String(call("Node", "nodeName", node)).toUpperCase();
  const isElement = (node: unknown) => call("Node", "nodeType", node) === 1;
  const spoken = (node: unknown): string => {
    const text = call("Node", "nodeValue", node);
    if (typeof text === "string") return call("Node", "nodeType", node) === 3 ? text : "";
    if (!isElement(node) || ["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"].includes(tag(node)))
      return "";
    return inside(node).map(spoken).join("");
  };
  const withRole = (node: unknown): unknown[] =>
    inside(node)
      .filter(isElement)
      .flatMap((child) => [
        ...(roles(child).includes("option") ? [child] : []),
        ...withRole(child),
      ]);
  // A page that gives a list's parts no role still marks each item for its keys or as a list's.
  const isItem = (node: unknown) =>
    tag(node) === "LI" ||
    ["tabindex", "aria-selected", "aria-disabled"].some((name) => attribute(node, name) !== "");
  const items = (node: unknown): unknown[] =>
    inside(node)
      .filter(isElement)
      .flatMap((child) => {
        const held = items(child);
        return held.length > 0 || !isItem(child) ? held : [child];
      });
  // A part with a role of its own, such as a grid's cell or a menu's command, says what it is.
  const hasRole = (node: unknown): boolean =>
    inside(node)
      .filter(isElement)
      .some((child) => {
        const said = roles(child).some((role) => !["none", "presentation", "img"].includes(role));
        return said || hasRole(child);
      });
  const words = (element: unknown) => spoken(element).replace(/\s+/g, " ").trim();
  return {
    ...walk,
    visible: (element) => {
      const box = drawn(element) ? call("Element", "getBoundingClientRect", element) : null;
      if (typeof box !== "object" || box === null) return false;
      return Number(Reflect.get(box, "width")) > 0 && Number(Reflect.get(box, "height")) > 0;
    },
    words,
    says: (option) => words(option) || attribute(option, "aria-label").replace(/\s+/g, " ").trim(),
    options: (box) => {
      if (roles(box).includes("listbox")) return withRole(box);
      return roles(box).length > 0 || hasRole(box) ? [] : items(box);
    },
  };
}

/** The reader of lists for the page that holds `element`, which its caller disposes. */
export async function listsFor(element: ElementHandle): Promise<JSHandle<Lists>> {
  const kit = await element.evaluateHandle(kitOnPage);
  const walk = await element.evaluateHandle(walkOnPage, kit);
  const lists = await element.evaluateHandle(listsOnPage, walk);
  await Promise.all([kit.dispose(), walk.dispose()]);
  return lists;
}
