// Whether a tick on a box or a radio button reaches something else on the page too, such as a button
// or another field. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";

/**
 * Whether something around `node`, a box or a radio button named `name`, takes its click too: a
 * button, a link or a summary, across open shadow roots. Chromium's label leaves a click on a native
 * box to that box, and passes one on a drawn box to its own field.
 */
function metAround(node: unknown, name: string): boolean {
  const specs =
    "Element.closest Element.matches Element.getAttribute Element.namespaceURI Element.localName Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host HTMLLabelElement.control Node.textContent";
  const parts = new Map(
    specs.split(" ").map((spec): [string, unknown] => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return [spec, d?.get ?? d?.value];
    }),
  );
  const run = (key: string, on: unknown, ...args: unknown[]): unknown => {
    const part = parts.get(key);
    if (typeof part !== "function") throw new Error("The browser has no such part.");
    return Reflect.apply(part, on, args);
  };
  const isHtml = (el: unknown, tag: string): boolean =>
    run("Element.namespaceURI", el) === "http://www.w3.org/1999/xhtml" &&
    run("Element.localName", el) === tag;
  const native = "input[type=checkbox i], input[type=radio i]";
  const isNative = run("Element.matches", node, native) === true;
  // The hidden field a drawn box stands for has that box's name, or none of its own.
  const namedAlike = (el: unknown): boolean =>
    ["aria-label", "aria-labelledby", "title"].every((key) => {
      const value = run("Element.getAttribute", el, key);
      return !value || value === name || value === run("Element.getAttribute", node, key);
    });
  const passed = new Set<unknown>([node, null]);
  const stepUp = (el: unknown): unknown => {
    const near = run("Element.assignedSlot", el) ?? run("Node.parentElement", el);
    const root = run("Node.getRootNode", el);
    if (near || root === run("Node.getRootNode", el, { composed: true })) return near;
    passed.add(run("ShadowRoot.host", root));
    return run("ShadowRoot.host", root);
  };
  let at = stepUp(node);
  for (let steps = 0; at; steps += 1, at = stepUp(at)) {
    if (steps > 1000) return true;
    const isLabel = isHtml(at, "label");
    const field = isLabel ? run("HTMLLabelElement.control", at) : null;
    // A box's own label may be drawn as a button.
    if (isLabel && field === node) continue;
    if (
      run(
        "Element.matches",
        at,
        'button, a, area, summary, [role~="button" i], [role~="link" i]',
      ) === true
    )
      return true;
    if (!isLabel || isNative || passed.has(field)) continue;
    const words = String(run("Node.textContent", at)).replaceAll(/\s+/gu, " ").trim();
    const isFor = run("Element.closest", field, "label") === at || words === name;
    if (!isFor || run("Element.matches", field, native) !== true || !namedAlike(field)) return true;
  }
  return false;
}

/**
 * Whether something inside `node`, a drawn box named `name`, takes its click: a button, a link, a
 * frame, a box with another name, or a label of a field outside it. The hidden box it is drawn for,
 * and that one's label, only pass the click on. It looks into open shadow roots and slots.
 */
function metInside(node: unknown, name: string): boolean {
  const specs =
    "Element.matches Element.getAttribute Element.namespaceURI Element.localName Element.children Element.shadowRoot DocumentFragment.children HTMLSlotElement.assignedElements HTMLLabelElement.control Node.textContent";
  const parts = new Map(
    specs.split(" ").map((spec): [string, unknown] => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return [spec, d?.get ?? d?.value];
    }),
  );
  const run = (key: string, on: unknown, ...args: unknown[]): unknown => {
    const part = parts.get(key);
    if (typeof part !== "function") throw new Error("The browser has no such part.");
    return Reflect.apply(part, on, args);
  };
  const isHtml = (el: unknown, tag: string): boolean =>
    run("Element.namespaceURI", el) === "http://www.w3.org/1999/xhtml" &&
    run("Element.localName", el) === tag;
  const others =
    'button, a, area, summary, iframe, object, embed, [role~="button" i], [role~="link" i], input:is([type=submit i], [type=image i], [type=button i], [type=reset i], [type=file i])';
  const boxes =
    'input:is([type=checkbox i], [type=radio i]), [role~="checkbox" i], [role~="radio" i], [role~="switch" i], [role~="menuitemcheckbox" i], [role~="menuitemradio" i]';
  const wordsOf = (el: unknown): string =>
    String(run("Node.textContent", el)).replaceAll(/\s+/gu, " ").trim();
  const namedAlike = (el: unknown): boolean =>
    ["", name, wordsOf(node)].includes(wordsOf(el)) &&
    ["aria-label", "aria-labelledby", "title"].every((key) => {
      const value = run("Element.getAttribute", el, key);
      return !value || value === name || value === run("Element.getAttribute", node, key);
    });
  // By index, since an old library on the page may have its own Object.values or Array.from.
  const childrenIn = (el: unknown): unknown[] => {
    const shadow = run("Element.shadowRoot", el);
    const lists = [
      run("Element.children", el),
      shadow ? run("DocumentFragment.children", shadow) : null,
      isHtml(el, "slot") ? run("HTMLSlotElement.assignedElements", el, { flatten: true }) : null,
    ];
    const found: unknown[] = [];
    for (const list of lists) {
      const length = typeof list === "object" && list ? Number(Reflect.get(list, "length")) : 0;
      for (let i = 0; i < length; i += 1)
        if (typeof list === "object" && list) found.push(Reflect.get(list, i));
    }
    return found;
  };
  const alike = new Set<unknown>([node, null]);
  const labelled: unknown[] = [];
  const stack = childrenIn(node);
  for (let visited = 0; stack.length > 0; visited += 1) {
    const next = stack.pop();
    if (visited > 2000 || run("Element.matches", next, others) === true) return true;
    if (run("Element.matches", next, boxes) === true && !namedAlike(next)) return true;
    if (run("Element.matches", next, boxes) === true) alike.add(next);
    if (isHtml(next, "label")) labelled.push(run("HTMLLabelElement.control", next));
    stack.push(...childrenIn(next));
  }
  return labelled.some((field) => !alike.has(field));
}

/** Whether a tick on `element`, a box or a radio button named `name`, reaches something else too. */
export const tickMeetsOther = async (element: ElementHandle, name: string): Promise<boolean> =>
  (await element.evaluate(metAround, name)) || (await element.evaluate(metInside, name));
