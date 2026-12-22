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

/** Returns the immediate composed parent element of `node` across slots and open shadow roots. */
export function parentOfOption(node: unknown): unknown {
  const specs = "Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host";
  const [slot, parent, rootOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof slot !== "function" ||
    typeof parent !== "function" ||
    typeof rootOf !== "function" ||
    typeof host !== "function"
  )
    return null;
  const root: unknown = Reflect.apply(rootOf, node, []);
  const whole: unknown = Reflect.apply(rootOf, node, [{ composed: true }]);
  return (
    Reflect.apply(slot, node, []) ??
    Reflect.apply(parent, node, []) ??
    (root === whole ? null : Reflect.apply(host, root, []))
  );
}

/** Collects every visible `[role~="listbox" i]` in `node`'s root and document (fails closed). */
export function collectVisibleListboxes(node: unknown): unknown[] {
  const specs =
    "Node.ownerDocument Node.getRootNode Node.nodeType Element.getBoundingClientRect Document.querySelectorAll DocumentFragment.querySelectorAll";
  const [ownerDoc, rootOf, nType, rectOf, docQuery, fragQuery] = specs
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
    typeof nType !== "function" ||
    typeof rectOf !== "function" ||
    typeof docQuery !== "function"
  )
    return [];
  const doc: unknown = Reflect.apply(ownerDoc, node, []);
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  const visible = (el: unknown): boolean => {
    const s: unknown = typeof getStyle === "function" ? Reflect.apply(getStyle, view, [el]) : null;
    if (typeof s !== "object" || s === null || Reflect.get(s, "display") === "none") return false;
    if (["hidden", "collapse"].includes(String(Reflect.get(s, "visibility")))) return false;
    const r: unknown = Reflect.apply(rectOf, el, []);
    return Boolean(
      r && Number(Reflect.get(r, "width") ?? 0) > 0 && Number(Reflect.get(r, "height") ?? 0) > 0,
    );
  };
  const root: unknown = Reflect.apply(rootOf, node, []) ?? doc;
  const scopes: [unknown, unknown][] = [];
  if (root && Reflect.apply(nType, root, []) === 11 && typeof fragQuery === "function")
    scopes.push([root, fragQuery]);
  if (doc) scopes.push([doc, docQuery]);
  const seen = new Set<unknown>();
  for (const [scope, query] of scopes) {
    if (typeof query !== "function") continue;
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
 * Resolves elements referenced by `ids` (even while hidden) plus descendant `[role~="listbox" i]`
 * inside them so sensitive pickers refuse before fill. Returns `"too_many"` on failure or > 16.
 */
export function findLinkedTargets(node: unknown, ids: readonly string[]): unknown[] | "too_many" {
  const specs =
    "Node.ownerDocument Node.getRootNode Node.nodeType Document.getElementById DocumentFragment.getElementById Element.querySelectorAll";
  const [oDoc, rOf, nType, dId, fragId, elQuery] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof oDoc !== "function" ||
    typeof rOf !== "function" ||
    typeof nType !== "function" ||
    typeof elQuery !== "function"
  )
    return "too_many";
  const doc: unknown = Reflect.apply(oDoc, node, []);
  const root: unknown = Reflect.apply(rOf, node, []) ?? doc;
  const isFrag = root !== null && root !== undefined && Reflect.apply(nType, root, []) === 11;
  const targets = new Set<unknown>();
  for (const id of ids) {
    const found =
      (typeof fragId === "function" && isFrag ? Reflect.apply(fragId, root, [id]) : null) ??
      (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
    if (found === null || found === undefined) continue;
    targets.add(found);
    const inner: unknown = Reflect.apply(elQuery, found, ['[role~="listbox" i]']);
    const n = typeof inner === "object" && inner ? Number(Reflect.get(inner, "length") ?? 0) : 0;
    if (targets.size + n > 16) return "too_many";
    for (let i = 0; i < n; i += 1) {
      const el: unknown = typeof inner === "object" && inner ? Reflect.get(inner, i) : null;
      if (el !== null && el !== undefined) targets.add(el);
    }
  }
  return targets.size > 16 ? "too_many" : [...targets];
}

/**
 * Returns visible listboxes inside elements referenced by `ids`, guarding `DocumentFragment`
 * lookup by `nodeType === 11` so disconnected elements never throw (fails closed without styles).
 */
export function findLinkedListboxes(node: unknown, ids: readonly string[]): unknown[] {
  const specs =
    "Node.ownerDocument Node.getRootNode Node.nodeType Element.getAttribute Element.getBoundingClientRect Document.getElementById DocumentFragment.getElementById Element.querySelectorAll";
  const [ownerDoc, rootOf, nType, getAttr, rectOf, docById, fragById, elQuery] = specs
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
    typeof nType !== "function" ||
    typeof getAttr !== "function" ||
    typeof rectOf !== "function" ||
    typeof elQuery !== "function"
  )
    return [];
  const doc: unknown = Reflect.apply(ownerDoc, node, []);
  const view: unknown = typeof doc === "object" && doc ? Reflect.get(doc, "defaultView") : null;
  const getStyle: unknown =
    typeof view === "object" && view ? Reflect.get(view, "getComputedStyle") : null;
  const visible = (el: unknown): boolean => {
    const s: unknown = typeof getStyle === "function" ? Reflect.apply(getStyle, view, [el]) : null;
    if (typeof s !== "object" || s === null || Reflect.get(s, "display") === "none") return false;
    if (["hidden", "collapse"].includes(String(Reflect.get(s, "visibility")))) return false;
    const r: unknown = Reflect.apply(rectOf, el, []);
    return Boolean(
      r && Number(Reflect.get(r, "width") ?? 0) > 0 && Number(Reflect.get(r, "height") ?? 0) > 0,
    );
  };
  const root: unknown = Reflect.apply(rootOf, node, []) ?? doc;
  const isFrag = Boolean(root) && Reflect.apply(nType, root, []) === 11;
  const boxes = new Set<unknown>();
  for (const id of ids) {
    const found =
      (typeof fragById === "function" && isFrag ? Reflect.apply(fragById, root, [id]) : null) ??
      (typeof docById === "function" && doc ? Reflect.apply(docById, doc, [id]) : null);
    if (!found) continue;
    const role: unknown = Reflect.apply(getAttr, found, ["role"]);
    if (typeof role === "string" && role.toLowerCase().split(/\s+/).includes("listbox")) {
      if (visible(found)) boxes.add(found);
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
 * Picks the single visible `[role~="option" i]` inside `boxes` matching `option` by value,
 * collapsed text, or `aria-label`. Refuses blank text matches and any ambiguous match.
 */
export function pickOptionElement(boxes: unknown, option: string) {
  if (boxes === "ambiguous") return "ambiguous";
  if (!Array.isArray(boxes) || boxes.length === 0) return "no_listbox";
  const specs =
    "Element.querySelectorAll Element.getBoundingClientRect Element.getAttribute Node.textContent Element.outerHTML";
  const [elQuery, rectOf, getAttr, textOf, htmlOf] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (typeof htmlOf !== "function" || typeof elQuery !== "function") return "unsafe_option";
  if (typeof getAttr !== "function" || typeof textOf !== "function") return "unsafe_option";
  const getStyle: unknown = Reflect.get(globalThis, "getComputedStyle");
  if (typeof rectOf !== "function" || typeof getStyle !== "function") return "unsafe_option";
  const visible = (el: unknown): boolean => {
    const s: unknown = Reflect.apply(getStyle, globalThis, [el]);
    if (typeof s !== "object" || s === null || Reflect.get(s, "display") === "none") return false;
    if (["hidden", "collapse"].includes(String(Reflect.get(s, "visibility")))) return false;
    const r: unknown = Reflect.apply(rectOf, el, []);
    return Boolean(
      r && Number(Reflect.get(r, "width") ?? 0) > 0 && Number(Reflect.get(r, "height") ?? 0) > 0,
    );
  };
  const wanted = option.replace(/\s+/g, " ").trim();
  const textMatch = (raw: unknown): boolean =>
    wanted !== "" && typeof raw === "string" && raw.replace(/\s+/g, " ").trim() === wanted;
  const attr = (el: unknown, key: string): unknown => Reflect.apply(getAttr, el, [key]);
  const shown = () =>
    boxes.flatMap((box) => {
      const list: ArrayLike<unknown> = Reflect.apply(elQuery, box, ['[role~="option" i]']);
      return Array.from(list).filter(visible);
    });
  const matches = () => {
    const options = shown();
    // The words come before the page's own value, which no one sees and may be another option's words.
    const texts = options.filter((el) => textMatch(Reflect.apply(textOf, el, [])));
    if (texts.length) return texts;
    const labels = options.filter((el) => textMatch(attr(el, "aria-label")));
    if (labels.length || wanted === "") return labels;
    return options.filter(
      (el) => attr(el, "data-value") === option || attr(el, "value") === option,
    );
  };
  const hits = matches();
  if (hits.length === 0) return shown().length === 0 ? "no_options" : "no_match";
  if (hits.length !== 1) return "ambiguous";
  const element = hits[0];
  const html: unknown = Reflect.apply(htmlOf, element, []);
  // A virtual list can reuse the same node for another answer during the hover wait.
  const valid = (current: unknown) => {
    if (!Array.isArray(current) || current.length !== boxes.length) return false;
    if (boxes.some((box, i) => box !== current[i])) return false;
    const now = matches();
    return now.length === 1 && now[0] === element && Reflect.apply(htmlOf, element, []) === html;
  };
  return { element, valid };
}

/**
 * The first 50 options `boxes` show, each with its text, or else its `aria-label`, and whether
 * there are more. Longer words than 300 characters are left out, since a cut option would match
 * nothing.
 */
export function readShownOptions(boxes: unknown): {
  options: { element: unknown; words: string }[];
  more: boolean;
} {
  const none = { options: [], more: false };
  if (!Array.isArray(boxes)) return none;
  const specs =
    "Element.querySelectorAll Element.getBoundingClientRect Element.getAttribute Node.textContent";
  const [elQuery, rectOf, getAttr, textOf] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  const getStyle: unknown = Reflect.get(globalThis, "getComputedStyle");
  if (typeof elQuery !== "function" || typeof rectOf !== "function") return none;
  if (typeof getAttr !== "function" || typeof textOf !== "function") return none;
  if (typeof getStyle !== "function") return none;
  const visible = (el: unknown): boolean => {
    const s: unknown = Reflect.apply(getStyle, globalThis, [el]);
    if (typeof s !== "object" || s === null || Reflect.get(s, "display") === "none") return false;
    if (["hidden", "collapse"].includes(String(Reflect.get(s, "visibility")))) return false;
    const r: unknown = Reflect.apply(rectOf, el, []);
    return Boolean(
      r && Number(Reflect.get(r, "width") ?? 0) > 0 && Number(Reflect.get(r, "height") ?? 0) > 0,
    );
  };
  const all = boxes.flatMap((box) => {
    const list: ArrayLike<unknown> = Reflect.apply(elQuery, box, ['[role~="option" i]']);
    return Array.from(list)
      .filter(visible)
      .flatMap((element) => {
        const said: unknown[] = [
          Reflect.apply(textOf, element, []),
          Reflect.apply(getAttr, element, ["aria-label"]),
        ];
        const words = said
          .map((one) => (typeof one === "string" ? one.replace(/\s+/g, " ").trim() : ""))
          .find((one) => one !== "");
        return words === undefined ? [] : [{ element, words }];
      });
  });
  const each = all.filter((one, at) => all.findIndex(({ words }) => words === one.words) === at);
  const options = each.filter(({ words }) => words.length <= 300).slice(0, 50);
  return { options, more: options.length < each.length };
}
