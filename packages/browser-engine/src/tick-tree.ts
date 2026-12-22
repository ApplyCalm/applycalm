// Whether a tick on a box or a radio button reaches something else on the page too, such as a button
// or another field. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";

/** What both walks share. Each runs in the page, so it calls nothing outside. */
interface Kit {
  /** Calls a method or getter of the browser's own, as "Element.matches". */
  readonly run: (key: string, on: unknown, ...args: unknown[]) => unknown;
  readonly isHtml: (el: unknown, tag: string) => boolean;
  /** The items of the list `run` gives for the same. */
  readonly listOf: (key: string, on: unknown, ...args: unknown[]) => unknown[];
  /** Whether `field` has the name of the drawn box `node`, which the read calls `name`. */
  readonly sameName: (field: unknown, node: unknown, name: string) => boolean;
}

interface Asked {
  readonly kit: Kit;
  readonly name: string;
}

function kitOnPage(): Kit {
  const specs =
    "Element.matches Element.getAttribute Element.namespaceURI Element.localName Element.assignedSlot Element.children Element.shadowRoot Node.parentElement Node.getRootNode Node.nodeType Node.textContent Document.getElementById DocumentFragment.getElementById DocumentFragment.children ShadowRoot.host HTMLSlotElement.assignedElements HTMLLabelElement.control HTMLInputElement.labels";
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
  // By index, since an old library on the page may have its own Object.values or Array.from.
  const listOf = (key: string, on: unknown, ...args: unknown[]): unknown[] => {
    const list = run(key, on, ...args);
    const items: unknown[] = [];
    const length = typeof list === "object" && list ? Number(Reflect.get(list, "length")) : 0;
    for (let i = 0; i < length; i += 1)
      if (typeof list === "object" && list) items.push(Reflect.get(list, i));
    return items;
  };
  const blanks = /\s+/gu;
  const tidy = (words: unknown): string =>
    typeof words === "string" ? words.replaceAll(blanks, " ").trim() : "";
  const said = (el: unknown, key: string): string => tidy(run("Element.getAttribute", el, key));
  const wordsOf = (el: unknown): string =>
    said(el, "aria-label") || tidy(run("Node.textContent", el));
  // What aria-labelledby names, its aria-label, all its labels, or its text.
  const nameOf = (el: unknown): string => {
    const root = run("Node.getRootNode", el);
    const kind = run("Node.nodeType", root) === 9 ? "Document" : "DocumentFragment";
    const ids = said(el, "aria-labelledby").split(" ");
    const named = ids.map((id) => run(`${kind}.getElementById`, root, id));
    const own = tidy(named.map((each) => (each ? wordsOf(each) : "")).join(" "));
    if (own || said(el, "aria-label")) return own || said(el, "aria-label");
    const from = isHtml(el, "input") ? listOf("HTMLInputElement.labels", el) : [el];
    return tidy(from.map(wordsOf).join(" ")) || said(el, "title");
  };
  // The read leaves out words the page hides from it and adds drawn ones, so the drawn box's name
  // is worked out here too, and the star of a required field and blanks count for nothing.
  const slight = /[\s*\u00AD\u200B]+/gu;
  const sameName = (field: unknown, node: unknown, name: string): boolean => {
    const theirs = nameOf(field).replaceAll(slight, "");
    const names = [name, nameOf(node)].map((each) => each.replaceAll(slight, ""));
    return theirs !== "" && names[0] !== "" && (theirs === names[0] || theirs === names[1]);
  };
  return { run, isHtml, listOf, sameName };
}

/**
 * What around `node`, a box or a radio button named `name`, takes its click too, across open shadow
 * roots: `other` is a button, a link, a summary or another field, and `label` only the label of
 * another field. Chromium's label leaves a click on a native box to that box, though the page may
 * listen on the label, and passes one on a drawn box to its own field.
 */
function metAround(node: unknown, { kit, name }: Asked): "none" | "label" | "other" {
  const { run, isHtml, sameName } = kit;
  const native = "input[type=checkbox i], input[type=radio i]";
  const isNative = run("Element.matches", node, native) === true;
  const passed = new Set<unknown>([node, null]);
  const stepUp = (el: unknown): unknown => {
    const near = run("Element.assignedSlot", el) ?? run("Node.parentElement", el);
    const root = run("Node.getRootNode", el);
    if (near || root === run("Node.getRootNode", el, { composed: true })) return near;
    passed.add(run("ShadowRoot.host", root));
    return run("ShadowRoot.host", root);
  };
  let met: "none" | "label" = "none";
  let at = stepUp(node);
  for (let steps = 0; at; steps += 1, at = stepUp(at)) {
    if (steps > 1000) return "other";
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
      return "other";
    if (!isLabel) continue;
    met = "label";
    if (isNative || passed.has(field)) continue;
    // A field with no name to compare may be any, so it is another one.
    if (run("Element.matches", field, native) !== true || !sameName(field, node, name))
      return "other";
  }
  return met;
}

/**
 * Whether something inside `node`, a drawn box named `name`, takes its click: a button, a link, a
 * frame, a box with another name, or a label of a field outside it. The hidden box it is drawn for,
 * and that one's label, only pass the click on. It looks into open shadow roots and slots.
 */
function metInside(node: unknown, { kit, name }: Asked): boolean {
  const { run, isHtml, listOf, sameName } = kit;
  const others =
    'button, a, area, summary, iframe, object, embed, [role~="button" i], [role~="link" i], input:is([type=submit i], [type=image i], [type=button i], [type=reset i], [type=file i])';
  const boxes =
    'input:is([type=checkbox i], [type=radio i]), [role~="checkbox" i], [role~="radio" i], [role~="switch" i], [role~="menuitemcheckbox" i], [role~="menuitemradio" i]';
  const childrenIn = (el: unknown): unknown[] => {
    const shadow = run("Element.shadowRoot", el);
    return [
      ...listOf("Element.children", el),
      ...(shadow ? listOf("DocumentFragment.children", shadow) : []),
      ...(isHtml(el, "slot")
        ? listOf("HTMLSlotElement.assignedElements", el, { flatten: true })
        : []),
    ];
  };
  const alike = new Set<unknown>([node, null]);
  const labelled: unknown[] = [];
  const stack = childrenIn(node);
  for (let visited = 0; stack.length > 0; visited += 1) {
    const next = stack.pop();
    if (visited > 2000 || run("Element.matches", next, others) === true) return true;
    if (run("Element.matches", next, boxes) === true) {
      if (!sameName(next, node, name)) return true;
      alike.add(next);
    }
    if (isHtml(next, "label")) labelled.push(run("HTMLLabelElement.control", next));
    stack.push(...childrenIn(next));
  }
  return labelled.some((field) => !alike.has(field));
}

/**
 * Whether a tick on `element`, a box or a radio button named `name`, reaches something else too, and
 * whether it stands in the label of another field, whose page may send on the click.
 */
export async function tickReaches(
  element: ElementHandle,
  name: string,
): Promise<{ readonly other: boolean; readonly label: boolean }> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const around = await element.evaluate(metAround, { kit, name });
    const other = around === "other" || (await element.evaluate(metInside, { kit, name }));
    return { other, label: around === "label" };
  } finally {
    await kit.dispose();
  }
}
