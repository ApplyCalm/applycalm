// What the guard reads of an element on the page, for an act and for a read that hides the person's
// values (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Seen } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";
import { writtenOf } from "./written.ts";

/** What the page tells of an element's tag and form ownership via DOM prototypes. */
interface TagAndForm {
  readonly tag: string;
  readonly inForm: boolean;
}

/** Reads `nodeName` and `.form` from DOM prototypes so shadowed properties cannot spoof submit checks. */
function tagAndForm(node: unknown): TagAndForm {
  const ctor: unknown = Reflect.get(globalThis, "Node");
  const proto: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : undefined;
  const nameGet =
    typeof proto === "object" && proto !== null
      ? Reflect.getOwnPropertyDescriptor(proto, "nodeName")?.get
      : undefined;
  const tagRaw: unknown = typeof nameGet === "function" ? Reflect.apply(nameGet, node, []) : "";
  const tag = typeof tagRaw === "string" ? tagRaw : "";
  const formCtors: Record<string, string> = {
    BUTTON: "HTMLButtonElement",
    INPUT: "HTMLInputElement",
    SELECT: "HTMLSelectElement",
    TEXTAREA: "HTMLTextAreaElement",
    FIELDSET: "HTMLFieldSetElement",
    OBJECT: "HTMLObjectElement",
    OUTPUT: "HTMLOutputElement",
    LABEL: "HTMLLabelElement",
  };
  const ctorName = formCtors[tag.toUpperCase()];
  if (ctorName === undefined) return { tag, inForm: false };
  const fc: unknown = Reflect.get(globalThis, ctorName);
  const fp: unknown = typeof fc === "function" ? Reflect.get(fc, "prototype") : undefined;
  const formGet =
    typeof fp === "object" && fp !== null
      ? Reflect.getOwnPropertyDescriptor(fp, "form")?.get
      : undefined;
  return {
    tag,
    inForm: typeof formGet !== "function" || Reflect.apply(formGet, node, []) !== null,
  };
}

/**
 * Whether `node` stands in a list box, a combobox or an option now, walking through slots and out
 * of open shadow roots. Fails closed (counts as in a list) past 1000 steps.
 */
function listedOnPage(node: unknown): boolean {
  const specs =
    "Element.assignedSlot Node.parentElement Element.getAttribute Node.getRootNode ShadowRoot.host";
  const [slot, parent, role, rootOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d =
      typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof slot !== "function" ||
    typeof parent !== "function" ||
    typeof role !== "function" ||
    typeof rootOf !== "function" ||
    typeof host !== "function"
  )
    return true;
  let at: unknown = node;
  for (let steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000) return true;
    const said: unknown = Reflect.apply(role, at, ["role"]);
    const words = (typeof said === "string" ? said : "").toLowerCase().split(/\s+/);
    if (words.some((word) => ["listbox", "combobox", "option"].includes(word))) return true;
    const root: unknown = Reflect.apply(rootOf, at, []);
    const whole: unknown = Reflect.apply(rootOf, at, [{ composed: true }]);
    const around: unknown = root === whole ? null : Reflect.apply(host, root, []);
    at = Reflect.apply(slot, at, []) ?? Reflect.apply(parent, at, []) ?? around;
  }
  return false;
}

/**
 * Whether Playwright puts a fill, a choice, a tick or an upload on `node` into another element,
 * read via DOM prototypes while also failing closed when element methods are shadowed.
 */
function retargetsOnPage(node: unknown, tag: string): boolean {
  const specs =
    "Element.matches Element.closest HTMLElement.isContentEditable Node.parentElement HTMLLabelElement.control";
  const [matches, closest, editable, parentEl, labelCtrl] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d =
        typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  const okOwn = (el: unknown): boolean =>
    typeof el === "object" &&
    el !== null &&
    typeof Reflect.get(el, "closest") === "function" &&
    typeof Reflect.get(el, "matches") === "function" &&
    ["undefined", "boolean"].includes(typeof Reflect.get(el, "isContentEditable")) &&
    typeof matches === "function";
  if (
    !okOwn(node) ||
    typeof matches !== "function" ||
    typeof closest !== "function" ||
    typeof editable !== "function" ||
    typeof parentEl !== "function"
  )
    return true;
  const isEd = (el: unknown): boolean => Reflect.apply(editable, el, []) === true;
  const own = Reflect.apply(matches, node, ["input, textarea, select"]) === true || isEd(node);
  const around: unknown = own
    ? node
    : (Reflect.apply(closest, node, [
        'button, [role~="button" i], [role~="checkbox" i], [role~="radio" i]',
      ]) ?? node);
  if (!okOwn(around)) return true;
  const named =
    isEd(around) ||
    Reflect.apply(matches, around, [
      'a, input, textarea, button, select, option, optgroup, [role~="link" i], [role~="button" i], [role~="checkbox" i], [role~="radio" i]',
    ]) === true;
  const label: unknown = named ? null : Reflect.apply(closest, around, ["label"]);
  const control: unknown =
    label !== null && label !== undefined && typeof labelCtrl === "function"
      ? Reflect.apply(labelCtrl, label, [])
      : undefined;
  const target: unknown = control === undefined || control === null ? around : control;
  const plain = ["input", "textarea"].includes(tag.toLowerCase());
  const parent: unknown = Reflect.apply(parentEl, node, []);
  return (
    (!plain && isEd(node) && parent !== null && parent !== undefined && isEd(parent)) ||
    target !== node
  );
}

/**
 * Whether clicking a button `node` activates an enclosing interactive control (submit button, link,
 * outer button, or `<label>` whose target is not `node`), traversing open shadow roots.
 */
function hasInteractiveAncestor(node: unknown): boolean {
  const specs =
    "Element.matches Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host HTMLLabelElement.control";
  const [matches, slot, parent, rootOf, host, labelCtrl] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d =
      typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof matches !== "function" ||
    typeof slot !== "function" ||
    typeof parent !== "function" ||
    typeof rootOf !== "function" ||
    typeof host !== "function" ||
    typeof labelCtrl !== "function"
  )
    return true;
  const interactive =
    'button, a, [role~="button" i], [role~="link" i], input[type=submit], input[type=image], input[type=button], input[type=reset]';
  const stepUp = (el: unknown): unknown => {
    const root: unknown = Reflect.apply(rootOf, el, []);
    const whole: unknown = Reflect.apply(rootOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(parent, el, []) ??
      (root === whole ? null : Reflect.apply(host, root, []))
    );
  };
  for (
    let at: unknown = stepUp(node), steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 1000) return true;
    if (Reflect.apply(matches, at, [interactive]) === true) return true;
    if (Reflect.apply(matches, at, ["label"]) === true && Reflect.apply(labelCtrl, at, []) !== node)
      return true;
  }
  return false;
}

/**
 * Whether a button `node` wraps an interactive descendant (such as a submit button, link, or
 * label), traversing open shadow roots.
 */
function hasInteractiveDescendant(node: unknown): boolean {
  const specs = "Element.matches Element.children Element.shadowRoot DocumentFragment.children";
  const [matches, childrenOf, shadowOf, fragChildren] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d =
      typeof p === "object" && p !== null ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof matches !== "function" ||
    typeof childrenOf !== "function" ||
    typeof shadowOf !== "function"
  )
    return true;
  const interactive =
    'button, a, label, [role~="button" i], [role~="link" i], input[type=submit], input[type=image], input[type=button], input[type=reset]';
  const stack: unknown[] = [];
  const enqueue = (el: unknown) => {
    const shadow: unknown = Reflect.apply(shadowOf, el, []);
    const lists = [
      Reflect.apply(childrenOf, el, []),
      shadow !== null && shadow !== undefined && typeof fragChildren === "function"
        ? Reflect.apply(fragChildren, shadow, [])
        : null,
    ];
    for (const list of lists) {
      const len = typeof list === "object" && list ? Number(Reflect.get(list, "length") ?? 0) : 0;
      for (let i = 0; i < len; i += 1) {
        const child: unknown = typeof list === "object" && list ? Reflect.get(list, i) : null;
        if (child !== null && child !== undefined) stack.push(child);
      }
    }
  };
  enqueue(node);
  for (let visited = 0; stack.length > 0; visited += 1) {
    if (visited > 2000) return true;
    const next = stack.pop();
    if (Reflect.apply(matches, next, [interactive]) === true) return true;
    enqueue(next);
  }
  return false;
}

/**
 * What the guard reads of an element: the read's role, name and groups, and its tag, type,
 * autocomplete, placeholder and form, whether Playwright acts on another element for it, and the
 * words the page wrote for it.
 */
export async function controlOf(element: ElementHandle, seen: Seen): Promise<Control> {
  const { tag, inForm } = await element.evaluate(tagAndForm);
  const baseElsewhere = await element.evaluate(retargetsOnPage, tag);
  const checkClickTree =
    !baseElsewhere && (seen.role === "button" || tag.toLowerCase() === "button");
  const clickInterferes =
    checkClickTree &&
    ((await element.evaluate(hasInteractiveAncestor)) ||
      (await element.evaluate(hasInteractiveDescendant)));
  const listed = await element.evaluate(listedOnPage);
  const type = await element.getAttribute("type");
  const autocomplete = await element.getAttribute("autocomplete");
  const placeholder = await element.getAttribute("placeholder");
  const written = await writtenOf(element, seen.role);
  return {
    ...seen,
    ...(listed ? { inList: true } : {}),
    tag,
    inForm,
    actsElsewhere: baseElsewhere || clickInterferes,
    written,
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
  };
}
