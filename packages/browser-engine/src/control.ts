// What the guard reads of an element on the page, for an act and for a read that hides the person's
// values (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Seen } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";
import { answerOf } from "./answer.ts";
import { opensList } from "./opens-list.ts";
import { writtenOf } from "./written.ts";

interface TagAndForm {
  readonly tag: string;
  readonly nodeName: string;
  readonly inForm: boolean;
}

// Use prototype getters because form controls can shadow properties. A prefixed XHTML
// button and an SVG link still need the same checks as their unprefixed names.
function tagAndForm(node: unknown): TagAndForm {
  const specs = "Node.nodeName Element.localName Element.namespaceURI";
  const [nameGet, localGet, nsGet] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  const tagRaw: unknown = typeof nameGet === "function" ? Reflect.apply(nameGet, node, []) : "";
  const nodeName = typeof tagRaw === "string" ? tagRaw : "";
  const local: unknown = typeof localGet === "function" ? Reflect.apply(localGet, node, []) : "";
  const ns: unknown = typeof nsGet === "function" ? Reflect.apply(nsGet, node, []) : undefined;
  const isHtml = ns === "http://www.w3.org/1999/xhtml" && typeof local === "string";
  const isSvgLink = ns === "http://www.w3.org/2000/svg" && local === "a";
  const tag = (isHtml && local === local.toLowerCase()) || isSvgLink ? local : nodeName;
  if (!isHtml) return { tag, nodeName, inForm: false };
  const formCtors = new Map<string, string>([
    ["button", "HTMLButtonElement"],
    ["input", "HTMLInputElement"],
    ["select", "HTMLSelectElement"],
    ["textarea", "HTMLTextAreaElement"],
    ["fieldset", "HTMLFieldSetElement"],
    ["object", "HTMLObjectElement"],
    ["output", "HTMLOutputElement"],
    ["label", "HTMLLabelElement"],
  ]);
  const ctorName = formCtors.get(local);
  if (ctorName === undefined) return { tag, nodeName, inForm: false };
  const fc: unknown = Reflect.get(globalThis, ctorName);
  const fp: unknown = typeof fc === "function" ? Reflect.get(fc, "prototype") : undefined;
  const formGet =
    typeof fp === "object" && fp ? Reflect.getOwnPropertyDescriptor(fp, "form")?.get : undefined;
  return {
    tag,
    nodeName,
    inForm: typeof formGet !== "function" || Reflect.apply(formGet, node, []) !== null,
  };
}

/**
 * Whether `node` stands in a list box, a combobox or an option now, as the page may move it into
 * one after the read, or hide the list from the read while the node shows. The walk goes up the
 * tree the page shows, through a slot and out of a shadow root, and reads a role as words in any
 * case. A walk that does not end counts as in a list. It runs in the page, so it calls nothing
 * outside.
 */
function listedOnPage(node: unknown): boolean {
  // A form's field named as a property hides the form's own, so each is read from the prototype.
  const specs =
    "Element.assignedSlot Node.parentElement Element.getAttribute Node.getRootNode ShadowRoot.host";
  const [slot, parent, role, rootOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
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
    // A shadow root's host is the element around it; a document has none. A shadow root is the one
    // root unlike the root across shadow roots, which holds for a root another window made too.
    const root: unknown = Reflect.apply(rootOf, at, []);
    const whole: unknown = Reflect.apply(rootOf, at, [{ composed: true }]);
    const around: unknown = root === whole ? null : Reflect.apply(host, root, []);
    at = Reflect.apply(slot, at, []) ?? Reflect.apply(parent, at, []) ?? around;
  }
  return false;
}

/**
 * Whether Playwright puts a fill, a choice, a tick or an upload on `node` into another element,
 * read on the page as its retarget and fill focus do. Checks HTML namespace before HTMLElement
 * getters so SVG/XML elements never throw Illegal invocation.
 */
function retargetsOnPage(node: unknown, tag: string): boolean {
  const specs =
    "Element.matches Element.closest Element.namespaceURI Element.localName HTMLElement.isContentEditable Node.parentElement HTMLLabelElement.control";
  const [matches, closest, nsGet, localGet, editable, parentEl, labelCtrl] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof matches !== "function" ||
    typeof closest !== "function" ||
    typeof nsGet !== "function" ||
    typeof localGet !== "function" ||
    typeof editable !== "function" ||
    typeof parentEl !== "function"
  )
    return true;
  const okOwn = (el: unknown): boolean =>
    typeof el === "object" &&
    el !== null &&
    typeof Reflect.get(el, "closest") === "function" &&
    typeof Reflect.get(el, "matches") === "function" &&
    ["undefined", "boolean"].includes(typeof Reflect.get(el, "isContentEditable")) &&
    typeof matches === "function";
  const isHtml = (el: unknown): boolean =>
    Reflect.apply(nsGet, el, []) === "http://www.w3.org/1999/xhtml";
  const isEd = (el: unknown): boolean => isHtml(el) && Reflect.apply(editable, el, []) === true;
  const labelTarget = (el: unknown): unknown =>
    isHtml(el) && Reflect.apply(localGet, el, []) === "label" && typeof labelCtrl === "function"
      ? Reflect.apply(labelCtrl, el, [])
      : null;
  if (!okOwn(node)) return true;
  const ownLabelTarget = labelTarget(node);
  if (ownLabelTarget !== null && ownLabelTarget !== node) return true;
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
  const target: unknown = (label ? labelTarget(label) : null) ?? around;
  const parent: unknown = Reflect.apply(parentEl, node, []);
  const parentEd = Boolean(parent && (isEd(parent) || Reflect.get(parent, "isContentEditable")));
  return (
    (!["input", "textarea"].includes(tag.toLowerCase()) && isEd(node) && parentEd) ||
    target !== node
  );
}

/**
 * Whether clicking a button `node` activates an enclosing interactive control (submit button, link,
 * outer button, or HTML `<label>` whose target is not `node`), traversing open shadow roots. A box
 * that `ticks` may stand in a label of nothing, or in one with the hidden box it is drawn for.
 */
function hasInteractiveAncestor(node: unknown, ticks: boolean): boolean {
  const specs =
    "Element.closest Element.matches Element.namespaceURI Element.localName Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host HTMLLabelElement.control";
  const [closest, matches, nsGet, localGet, slot, parent, rootOf, host, labelCtrl] = specs
    .split(" ")
    .map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof closest !== "function" ||
    typeof matches !== "function" ||
    typeof nsGet !== "function" ||
    typeof localGet !== "function" ||
    typeof slot !== "function" ||
    typeof parent !== "function" ||
    typeof rootOf !== "function" ||
    typeof host !== "function" ||
    typeof labelCtrl !== "function"
  )
    return true;
  const interactive = ticks
    ? 'button, a, area, summary, [role~="button" i], [role~="link" i]'
    : 'button, a, area, [role~="button" i], [role~="link" i], [role~="checkbox" i], [role~="radio" i], [role~="switch" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i], input[type=file i], input[type=checkbox i], input[type=radio i]';
  const native = "input[type=checkbox i], input[type=radio i]";
  // The hidden box a drawn one stands for has no name of its own, only the label's.
  const twin = `:is(${native}):not([aria-label], [aria-labelledby], [title])`;
  const spares = (label: unknown, control: unknown): boolean =>
    control === null ||
    (Reflect.apply(matches, node, [native]) !== true &&
      Reflect.apply(matches, control, [twin]) === true &&
      Reflect.apply(closest, control, ["label"]) === label);
  const stepUp = (el: unknown): unknown => {
    const r: unknown = Reflect.apply(rootOf, el, []);
    const w: unknown = Reflect.apply(rootOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(parent, el, []) ??
      (r === w ? null : Reflect.apply(host, r, []))
    );
  };
  for (
    let at: unknown = stepUp(node), steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 1000) return true;
    const isHtmlLabel =
      Reflect.apply(nsGet, at, []) === "http://www.w3.org/1999/xhtml" &&
      Reflect.apply(localGet, at, []) === "label";
    const control: unknown = isHtmlLabel ? Reflect.apply(labelCtrl, at, []) : node;
    // A box's own label may be drawn as a button.
    if (ticks && isHtmlLabel && control === node) continue;
    if (Reflect.apply(matches, at, [interactive]) === true) return true;
    if (control !== node && !(ticks && spares(at, control))) return true;
  }
  return false;
}

/**
 * Whether a button `node` wraps an interactive descendant (such as a submit button, link, or
 * label), traversing open shadow roots and slotted elements (`assignedElements`). A drawn box that
 * `ticks` may hold the hidden box it stands for, with a label of that box or of nothing.
 */
function hasInteractiveDescendant(node: unknown, ticks: boolean): boolean {
  const specs =
    "Element.matches Element.namespaceURI Element.localName Element.children Element.shadowRoot DocumentFragment.children HTMLSlotElement.assignedElements HTMLLabelElement.control";
  const [matches, nsGet, localGet, childrenOf, shadowOf, fragChildren, assignedEls, labelCtrl] =
    specs.split(" ").map((spec): unknown => {
      const [k = "", n = ""] = spec.split(".");
      const c: unknown = Reflect.get(globalThis, k);
      const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
      const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
      return d?.get ?? d?.value;
    });
  if (
    typeof matches !== "function" ||
    typeof nsGet !== "function" ||
    typeof localGet !== "function" ||
    typeof childrenOf !== "function" ||
    typeof shadowOf !== "function" ||
    typeof fragChildren !== "function" ||
    typeof assignedEls !== "function" ||
    typeof labelCtrl !== "function"
  )
    return true;
  const native = "input[type=checkbox i], input[type=radio i]";
  const forwards = (label: unknown): boolean => {
    const control: unknown = Reflect.apply(labelCtrl, label, []);
    return control !== null && Reflect.apply(matches, control, [native]) !== true;
  };
  const isHtml = (el: unknown, name: string): boolean =>
    Reflect.apply(nsGet, el, []) === "http://www.w3.org/1999/xhtml" &&
    Reflect.apply(localGet, el, []) === name;
  const interactive = ticks
    ? 'button, a, area, summary, iframe, object, embed, [role~="button" i], [role~="link" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i], input[type=file i]'
    : 'button, a, area, label, iframe, object, embed, [role~="button" i], [role~="link" i], [role~="checkbox" i], [role~="radio" i], [role~="switch" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i], input[type=file i], input[type=checkbox i], input[type=radio i]';
  const stack: unknown[] = [];
  const enqueue = (el: unknown) => {
    const shadow: unknown = Reflect.apply(shadowOf, el, []);
    const isSlot = isHtml(el, "slot");
    const lists = [
      Reflect.apply(childrenOf, el, []),
      shadow !== null && shadow !== undefined ? Reflect.apply(fragChildren, shadow, []) : null,
      isSlot ? Reflect.apply(assignedEls, el, [{ flatten: true }]) : null,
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
    if (ticks && isHtml(next, "label") && forwards(next)) return true;
    enqueue(next);
  }
  return false;
}

const TICKED_ROLES = new Set("checkbox radio switch menuitemcheckbox menuitemradio".split(" "));

/**
 * What the guard reads of an element: the read's role, name and groups, and its tag, type,
 * autocomplete, placeholder and form, whether Playwright acts on another element for it, and the
 * words the page wrote for it.
 */
export async function controlOf(element: ElementHandle, seen: Seen): Promise<Control> {
  // Playwright reads these in its isolated world. The page can replace its own getAttribute.
  const [{ tag, nodeName, inForm }, type, autocomplete, placeholder] = await Promise.all([
    element.evaluate(tagAndForm),
    element.getAttribute("type"),
    element.getAttribute("autocomplete"),
    element.getAttribute("placeholder"),
  ]);
  const baseElsewhere = await element.evaluate(retargetsOnPage, nodeName);
  // File inputs report ARIA role "button" in Chromium, but setInputFiles writes directly without
  // clicking enclosing dropzones; click on <input type="file"> is rejected in decideClick.
  const isFileInput = tag.toLowerCase() === "input" && type?.toLowerCase() === "file";
  // A button of a choice's role is pressed as any other, an input too.
  const isButton =
    seen.role === "button" || tag.toLowerCase() === "button" || type?.toLowerCase() === "button";
  const checkClickTree = !baseElsewhere && !isFileInput && isButton;
  // A tick is a click too, which a button, a link, a summary or a label around the box takes.
  const ticks = !baseElsewhere && !isButton && TICKED_ROLES.has(seen.role);
  const clickInterferes =
    (checkClickTree || ticks) &&
    ((await element.evaluate(hasInteractiveAncestor, ticks)) ||
      (await element.evaluate(hasInteractiveDescendant, ticks)));
  const listed = await element.evaluate(listedOnPage);
  const written = await writtenOf(element, seen.role);
  return {
    ...seen,
    ...(listed ? { inList: true } : {}),
    tag,
    inForm,
    actsElsewhere: baseElsewhere || clickInterferes,
    written,
    ...(await answerOf(element, seen)),
    ...((await opensList(element, seen.role)) ? { opensList: true } : {}),
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
  };
}
