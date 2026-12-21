// Synchronous DOM evaluations for custom ARIA combobox discovery and option matching (combobox.ts).
// Every function runs inside Chromium via Playwright evaluate/evaluateHandle, reads element DOM
// methods from prototypes so shadowed own properties cannot spoof them, and fails closed if missing.
// Wait polling happens on Node (never via page timers). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";

/** Minimal node surface needed in page evaluation without importing DOM lib types. */
export interface FocusNode {
  readonly shadowRoot?: { readonly activeElement: FocusNode | null } | null;
}

/** Verifies focus actually landed on `element`, following open shadow roots via prototypes. */
export async function isFocused(element: ElementHandle): Promise<boolean> {
  return element.evaluate((node: unknown) => {
    const specs =
      "Node.ownerDocument Document.activeElement Element.shadowRoot ShadowRoot.activeElement";
    const [ownerDoc, docActive, shadowOf, shadowActive] = specs.split(" ").map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
    if (typeof ownerDoc !== "function" || typeof docActive !== "function") return false;
    const doc: unknown = Reflect.apply(ownerDoc, node, []);
    if (typeof doc !== "object" || doc === null) return false;
    let active: unknown = Reflect.apply(docActive, doc, []);
    for (let steps = 0; steps < 64 && typeof active === "object" && active !== null; steps += 1) {
      if (typeof shadowOf !== "function" || typeof shadowActive !== "function") break;
      const shadow: unknown = Reflect.apply(shadowOf, active, []);
      if (typeof shadow !== "object" || shadow === null) break;
      const inner: unknown = Reflect.apply(shadowActive, shadow, []);
      if (inner === null || inner === undefined) break;
      active = inner;
    }
    return active === node;
  });
}

/** Verifies `element` is still attached to its document before restoring a filtered value. */
export async function isConnected(element: ElementHandle): Promise<boolean> {
  return element.evaluate((node: unknown) => {
    const ctor: unknown = Reflect.get(globalThis, "Node");
    const shape: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : undefined;
    const getter =
      typeof shape === "object" && shape !== null
        ? Reflect.getOwnPropertyDescriptor(shape, "isConnected")?.get
        : undefined;
    return typeof getter === "function" && Reflect.apply(getter, node, []) === true;
  });
}

/** Collects every visible `[role~="listbox" i]` in `node`'s root and document (fails closed). */
export function collectVisibleListboxes(node: unknown): unknown[] {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getClientRects Document.querySelectorAll DocumentFragment.querySelectorAll";
  const [ownerDoc, rootOf, rectsOf, docQuery, fragQuery] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof ownerDoc !== "function" ||
    typeof rootOf !== "function" ||
    typeof rectsOf !== "function" ||
    typeof docQuery !== "function"
  )
    return [];
  const doc: unknown = Reflect.apply(ownerDoc, node, []);
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  const visible = (el: unknown): boolean => {
    const rects: unknown = Reflect.apply(rectsOf, el, []);
    if (typeof rects !== "object" || !rects || Reflect.get(rects, "length") === 0) return false;
    if (typeof getStyle !== "function") return false;
    const s: unknown = Reflect.apply(getStyle, view, [el]);
    return (
      typeof s === "object" &&
      s !== null &&
      Reflect.get(s, "display") !== "none" &&
      Reflect.get(s, "visibility") !== "hidden"
    );
  };
  const root: unknown = Reflect.apply(rootOf, node, []) ?? doc;
  const seen = new Set<unknown>();
  for (const scope of doc !== null && doc !== undefined && doc !== root ? [root, doc] : [root]) {
    const query = scope === doc ? docQuery : fragQuery;
    if (typeof query !== "function" || scope === null || scope === undefined) continue;
    const list: unknown = Reflect.apply(query, scope, ['[role~="listbox" i]']);
    const count = typeof list === "object" && list ? Number(Reflect.get(list, "length") ?? 0) : 0;
    for (let i = 0; i < count; i += 1) {
      const el: unknown = typeof list === "object" && list ? Reflect.get(list, i) : null;
      if (visible(el)) seen.add(el);
    }
  }
  return [...seen];
}

/** Reads referenced element IDs from `aria-controls` and `aria-owns` via prototype descriptors. */
export function readLinkedIds(node: unknown): string[] {
  const ctor: unknown = Reflect.get(globalThis, "Element");
  const proto: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : undefined;
  const getAttr =
    typeof proto === "object" && proto !== null
      ? Reflect.getOwnPropertyDescriptor(proto, "getAttribute")?.value
      : undefined;
  if (typeof getAttr !== "function") return [];
  return ["aria-controls", "aria-owns"]
    .map((attr) => Reflect.apply(getAttr, node, [attr]))
    .flatMap((raw) => (typeof raw === "string" ? raw.trim().split(/\s+/) : []))
    .filter(Boolean);
}

/**
 * Returns visible listboxes inside elements referenced by `ids`, using `DocumentFragment.prototype`
 * for shadow-scoped IDs (fails closed without styles).
 */
export function findLinkedListboxes(node: unknown, ids: readonly string[]): unknown[] {
  const specs =
    "Node.ownerDocument Node.getRootNode Element.getAttribute Element.getClientRects Document.getElementById DocumentFragment.getElementById Element.querySelectorAll";
  const [ownerDoc, rootOf, getAttr, rectsOf, docById, fragById, elQuery] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof ownerDoc !== "function" ||
    typeof rootOf !== "function" ||
    typeof getAttr !== "function" ||
    typeof rectsOf !== "function" ||
    typeof elQuery !== "function"
  )
    return [];
  const doc: unknown = Reflect.apply(ownerDoc, node, []);
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  const visible = (el: unknown): boolean => {
    const rects: unknown = Reflect.apply(rectsOf, el, []);
    if (typeof rects !== "object" || !rects || Reflect.get(rects, "length") === 0) return false;
    if (typeof getStyle !== "function") return false;
    const s: unknown = Reflect.apply(getStyle, view, [el]);
    return (
      typeof s === "object" &&
      s !== null &&
      Reflect.get(s, "display") !== "none" &&
      Reflect.get(s, "visibility") !== "hidden"
    );
  };
  const root: unknown = Reflect.apply(rootOf, node, []) ?? doc;
  const boxes = new Set<unknown>();
  for (const id of ids) {
    const found =
      (typeof fragById === "function" && root !== doc && root
        ? Reflect.apply(fragById, root, [id])
        : null) ??
      (typeof docById === "function" && doc ? Reflect.apply(docById, doc, [id]) : null);
    if (!found || !visible(found)) continue;
    const role: unknown = Reflect.apply(getAttr, found, ["role"]);
    if (typeof role === "string" && role.toLowerCase().split(/\s+/).includes("listbox")) {
      boxes.add(found);
      continue;
    }
    const inner: unknown = Reflect.apply(elQuery, found, ['[role~="listbox" i]']);
    const n = typeof inner === "object" && inner ? Number(Reflect.get(inner, "length") ?? 0) : 0;
    for (let i = 0; i < n; i += 1) {
      const el: unknown = typeof inner === "object" && inner ? Reflect.get(inner, i) : null;
      if (visible(el)) boxes.add(el);
    }
  }
  return [...boxes];
}

/**
 * Picks the visible `[role~="option" i]` inside `boxes` matching `option` by value, collapsed text,
 * or `aria-label`. Refuses blank text matches and ambiguous multi-listbox matches.
 */
export function pickOptionElement(boxes: readonly unknown[], option: string): unknown {
  const specs =
    "Node.ownerDocument Element.querySelectorAll Element.getClientRects Element.getAttribute Node.textContent";
  const [ownerDoc, elQuery, rectsOf, getAttr, textOf] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof ownerDoc !== "function" ||
    typeof elQuery !== "function" ||
    typeof rectsOf !== "function" ||
    typeof getAttr !== "function" ||
    typeof textOf !== "function"
  )
    return "unsafe_option";
  const first = boxes[0];
  if (first === undefined) return "no_listbox";
  const doc: unknown = Reflect.apply(ownerDoc, first, []);
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  const visible = (el: unknown): boolean => {
    const rects: unknown = Reflect.apply(rectsOf, el, []);
    if (typeof rects !== "object" || !rects || Reflect.get(rects, "length") === 0) return false;
    if (typeof getStyle !== "function") return false;
    const s: unknown = Reflect.apply(getStyle, view, [el]);
    return (
      typeof s === "object" &&
      s !== null &&
      Reflect.get(s, "display") !== "none" &&
      Reflect.get(s, "visibility") !== "hidden"
    );
  };
  const wanted = option.replace(/\s+/g, " ").trim();
  const textMatch = (raw: unknown): boolean =>
    wanted !== "" && typeof raw === "string" && raw.replace(/\s+/g, " ").trim() === wanted;
  const options: unknown[] = [];
  for (const box of boxes) {
    const list: unknown = Reflect.apply(elQuery, box, ['[role~="option" i]']);
    const n = typeof list === "object" && list ? Number(Reflect.get(list, "length") ?? 0) : 0;
    for (let i = 0; i < n; i += 1) {
      const opt: unknown = typeof list === "object" && list ? Reflect.get(list, i) : null;
      if (visible(opt)) options.push(opt);
    }
  }
  const byValue = options.filter(
    (opt) =>
      Reflect.apply(getAttr, opt, ["data-value"]) === option ||
      Reflect.apply(getAttr, opt, ["value"]) === option,
  );
  const byText = options.filter((opt) => textMatch(Reflect.apply(textOf, opt, [])));
  const byLabel = options.filter((opt) => textMatch(Reflect.apply(getAttr, opt, ["aria-label"])));
  const hits = byValue.length > 0 ? byValue : byText.length > 0 ? byText : byLabel;
  if (hits.length === 0) return "no_match";
  if (boxes.length > 1 && hits.length > 1) return "ambiguous";
  return hits[0];
}
