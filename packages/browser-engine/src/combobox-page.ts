// Synchronous DOM evaluations for custom ARIA combobox discovery and option matching (combobox.ts).
// Every function runs inside Chromium via Playwright evaluate/evaluateHandle, reads element DOM
// methods from prototypes so shadowed own properties cannot spoof them, and fails closed if missing.
// Wait polling happens on Node (never via page timers). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Lists } from "./combobox-lists.ts";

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

/** What stood on the page before the field opened, with the reader that saw it. */
export interface Before {
  readonly lists: Lists;
  readonly shown: readonly unknown[];
  /** Whether only the words an option shows pick it, as the person said yes to those. */
  readonly byWords: boolean;
}

/** Collects every visible element of `selector` in each root around `node` (fails closed). */
export function collectShown(
  node: unknown,
  {
    lists,
    selector,
    byWords = false,
  }: { readonly lists: Lists; readonly selector: string; readonly byWords?: boolean },
): Before {
  lists.again();
  const { call, listOf, state } = lists.kit;
  const all = lists.roots(node).flatMap((root) => {
    const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
    return listOf(call(kind, "querySelectorAll", root, selector));
  });
  const shown = [...new Set(all)].filter(lists.visible);
  return { lists, shown: state.unread ? [] : shown, byWords };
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
export function findLinkedTargets(
  node: unknown,
  { ids, before: { lists } }: { readonly ids: readonly string[]; readonly before: Before },
): unknown[] | "too_many" {
  lists.again();
  const { call, listOf, state } = lists.kit;
  const targets = new Set<unknown>();
  for (const id of ids) {
    const found = lists.named(node, id);
    if (found === undefined) continue;
    targets.add(found);
    const inner = listOf(call("Element", "querySelectorAll", found, '[role~="listbox" i]'));
    for (const one of inner) targets.add(one);
    if (targets.size > 16) return "too_many";
  }
  return state.unread ? "too_many" : [...targets];
}

/**
 * Returns visible listboxes inside elements referenced by `ids`. One whose parts say no role counts
 * only while the field says it is open, and only when it did not show before the field opened.
 */
export function findLinkedListboxes(
  node: unknown,
  { ids, before }: { readonly ids: readonly string[]; readonly before: Before },
): unknown[] {
  const { lists, shown } = before;
  lists.again();
  const { call, listOf, state } = lists.kit;
  const open = lists.attribute(node, "aria-expanded").trim().toLowerCase() === "true";
  const boxes = new Set<unknown>();
  for (const id of ids) {
    const found = lists.named(node, id);
    if (found === undefined) continue;
    const own = lists.roles(found).includes("listbox");
    const inner = own
      ? [found]
      : listOf(call("Element", "querySelectorAll", found, '[role~="listbox" i]'));
    for (const one of inner) if (lists.visible(one)) boxes.add(one);
    const opened = inner.length === 0 && open && !shown.includes(found) && lists.visible(found);
    if (opened && lists.options(found).length > 0) boxes.add(found);
  }
  return state.unread ? [] : [...boxes];
}

/** The element that has the focus, when it is `node` or stands in one of `boxes`, or nothing. */
export function focusedWith(
  node: unknown,
  { before: { lists }, boxes }: { readonly before: Before; readonly boxes: unknown },
): unknown {
  lists.again();
  const { call, state } = lists.kit;
  let active = call("Document", "activeElement", call("Node", "ownerDocument", node));
  for (let steps = 0; steps < 64; steps += 1) {
    const shadow = call("Element", "shadowRoot", active) ?? null;
    const inner = shadow === null ? null : call("ShadowRoot", "activeElement", shadow);
    if (inner === null || inner === undefined) break;
    active = inner;
  }
  if (active === node) return node;
  for (let at = active, steps = 0; steps < 1000 && !state.unread; steps += 1) {
    if (at === null || at === undefined) return null;
    if (Array.isArray(boxes) && boxes.includes(at)) return active;
    at = lists.around(at);
  }
  return null;
}

/**
 * Picks the single visible option inside `boxes` matching `option` by value, collapsed text, or
 * `aria-label`. Refuses blank text matches and any ambiguous match.
 */
export function pickOptionElement(
  boxes: unknown,
  { before: { lists, byWords }, option }: { readonly before: Before; readonly option: string },
) {
  if (boxes === "ambiguous") return "ambiguous";
  if (!Array.isArray(boxes) || boxes.length === 0) return "no_listbox";
  const { call, state } = lists.kit;
  const wanted = option.replace(/\s+/g, " ").trim();
  const shown = (): unknown[] => {
    lists.again();
    return boxes.flatMap((box) => lists.options(box)).filter(lists.visible);
  };
  const matches = () => {
    const options = shown();
    const names = lists.names(options);
    if (byWords)
      return options.filter(
        (el, at) => wanted !== "" && (names[at]?.name || lists.label(el)) === wanted,
      );
    // The words come before the page's own value, which no one sees and may be another option's words.
    const texts = options.filter((_, at) => wanted !== "" && names[at]?.name === wanted);
    if (texts.length) return texts;
    const whole = options.filter((_, at) => wanted !== "" && names[at]?.whole === wanted);
    if (whole.length) return whole;
    const labels = options.filter((el) => wanted !== "" && lists.label(el) === wanted);
    if (labels.length || wanted === "") return labels;
    return options.filter((el) =>
      ["data-value", "value"].some((name) => lists.attribute(el, name) === option),
    );
  };
  const hits = matches();
  if (state.unread) return "unsafe_option";
  if (hits.length === 0) return shown().length === 0 ? "no_options" : "no_match";
  if (hits.length !== 1) return "ambiguous";
  const element = hits[0];
  // The words count too, as a page can give an option's through a slot or a shadow root.
  const written = () => [call("Element", "outerHTML", element), lists.words(element)].join("\n");
  const first = written();
  const holds = () => lists.words(element) || lists.label(element);
  const words = holds();
  // A page may light it up as it is pressed, but its words must stay.
  const stands = () => {
    const now = matches();
    return now.length === 1 && now[0] === element && holds() === words && !state.unread;
  };
  // A virtual list can reuse the same node for another answer during the hover wait.
  const valid = (current: unknown) => {
    if (!Array.isArray(current) || current.length !== boxes.length) return false;
    if (boxes.some((box, i) => box !== current[i])) return false;
    return stands() && written() === first && !state.unread;
  };
  const page = () => call("Node", "ownerDocument", element);
  return { element, valid, stands, page };
}

/**
 * The first 50 options `boxes` show, each with its text, or else its `aria-label`, whether there are
 * more, and the words of `every` one. Longer words than 300 characters are left out, since a cut
 * option would match nothing.
 */
export function readShownOptions(
  boxes: unknown,
  { lists }: Before,
): { options: { element: unknown; words: string }[]; more: boolean; every: string[] } {
  if (!Array.isArray(boxes)) return { options: [], more: false, every: [] };
  lists.again();
  const shown = boxes.flatMap((box) => lists.options(box)).filter(lists.visible);
  const names = lists.names(shown);
  const all = shown.flatMap((element, at) => {
    const words = names[at]?.name || lists.label(element);
    return words === "" ? [] : [{ element, words }];
  });
  if (lists.kit.state.unread) return { options: [], more: false, every: [] };
  const each = all.filter((one, at) => all.findIndex(({ words }) => words === one.words) === at);
  const whole = each.filter(({ words }) => words.length <= 300);
  const options = whole.slice(0, 50);
  return { options, more: options.length < each.length, every: whole.map(({ words }) => words) };
}
