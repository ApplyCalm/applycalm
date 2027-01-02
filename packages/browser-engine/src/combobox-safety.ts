// Prototype-safe safety and sensitivity evaluations for custom ARIA combobox options
// (combobox.ts). Runs in Chromium via Playwright evaluate; walks open shadow roots and slotted
// elements, keeps raw odd characters intact, and fails closed if prototypes or bounds fail.
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import { type Before, parentOfOption } from "./combobox-page.ts";
import { type Element as Control, optionRefused } from "./guard/act.ts";
import { withCyrillicI } from "./guard/cyrillic-i.ts";
import { holdsOdd } from "./guard/odd.ts";
import { namesSending } from "./guard/sends.ts";
import { isSensitive } from "./guard/sensitive.ts";
import { onSameLabel } from "./lists-label.ts";
import { writtenOf } from "./written.ts";

/**
 * Whether any option word source, `writtenOf` text, or enclosing listbox, fieldset, landmark, or
 * control group (including group-to-group pairs like `"Number"` + `"Passport"`) is sensitive or
 * holds odd characters. Passes `role: "option"` on option and written strings so standalone
 * `"Bank"` or `"بنك"` industry options stay allowed. A Latin "i" in a Cyrillic word reads as its own
 * letter, as in a field's words.
 */
export function isUnsafeOptionText(
  groups: readonly string[],
  optionTexts: readonly string[],
  written: readonly string[] = [],
): boolean {
  const nonEmptyGroups = groups.filter(Boolean).map(withCyrillicI);
  const nonEmptyParts = optionTexts.filter(Boolean).map(withCyrillicI);
  const nonEmptyWritten = written.filter(Boolean).map(withCyrillicI);
  if (
    nonEmptyGroups.some(holdsOdd) ||
    nonEmptyParts.some(holdsOdd) ||
    nonEmptyWritten.some(holdsOdd)
  )
    return true;
  if (
    nonEmptyGroups.some((group, index) =>
      isSensitive({
        name: group,
        groups: nonEmptyGroups.filter((_, other) => other !== index),
      }),
    )
  )
    return true;
  const joined = nonEmptyParts.join(" ");
  const candidates = nonEmptyParts.length > 1 ? [...nonEmptyParts, joined] : nonEmptyParts;
  return [...candidates, ...nonEmptyWritten].some((part) =>
    isSensitive({ name: part, role: "option", groups: nonEmptyGroups }),
  );
}

/** What the read shows a list's field to be about, its question beside it included. */
const wordsAbout = ({ name, beside = "", groups = [] }: Control): readonly string[] => [
  name,
  beside,
  ...groups,
];

/** Reads ancestor `writtenOf(..., "group")` text for an option's composed parent element. */
async function readAncestorWritten(optionEl: ElementHandle): Promise<readonly string[] | "unread"> {
  const parent = await optionEl.evaluateHandle(parentOfOption);
  try {
    const el = parent.asElement();
    return el === null ? "unread" : await writtenOf(el, "group");
  } finally {
    await parent.dispose();
  }
}

// The attributes a list the page draws keeps an option's value in.
const VALUES = ["value", "data-value", "data-key", "data-id"];

/**
 * Why the words of an option, or of a group around it, or its value leave it to the person: they read
 * as a field only the person fills, hold an odd character or a bank number, or cannot be read.
 */
async function wordsRefusal(
  target: ElementHandle,
  control: Control,
  boxes: JSHandle<unknown>,
): Promise<"sensitive_field" | "bank_number" | undefined> {
  const words = await target.evaluate(readOptionOwnWords);
  const labels = await target.evaluate(readAncestorLabels, boxes);
  const refs = await target.evaluate(readAncestorLabelledBy, false);
  const around = await readAncestorWritten(target);
  const written = await writtenOf(target, "option");
  if (words === null || labels === null || refs === null) return "sensitive_field";
  if (around === "unread" || written === "unread") return "sensitive_field";
  const groups = [...labels, ...refs, ...around, ...wordsAbout(control)];
  if (isUnsafeOptionText(groups, words, written)) return "sensitive_field";
  const values = await Promise.all(VALUES.map((name) => target.getAttribute(name)));
  return optionRefused([...words, ...written, ...values.map((value) => value ?? "")]);
}

/**
 * Whether an item that says no role of its own names sending, as "Submit application" does. The
 * page never said that such an item is an answer, so its words must not say it is a command. The
 * words around it do not count, as in "Select all that apply".
 */
async function namesCommand(target: ElementHandle, before: JSHandle<Before>): Promise<boolean> {
  const role = (await target.getAttribute("role")) ?? "";
  if (role.toLowerCase().split(/\s+/).includes("option")) return false;
  const own = await target.evaluate(readOptionOwnWords);
  // A shadow root or a slot shows words the item's own text lacks.
  const shown = await before.evaluate(({ lists }, item) => {
    lists.again();
    const words = lists.words(item);
    return lists.kit.state.unread ? null : words;
  }, target);
  return (
    own === null || shown === null || [...own, shown].some((words) => namesSending(words, "button"))
  );
}

export interface ListOf {
  /** The field the list is of. */
  readonly element: ElementHandle;
  readonly control: Control;
  readonly before: JSHandle<Before>;
}

/** Why an option of a drawn list is not picked. */
export type OptionRefusal = "drawn_list" | "sensitive_field" | "bank_number";

/**
 * Why the guard leaves an option of `boxes` to the person, or nothing when it may be clicked.
 */
export async function optionRefusal(
  target: ElementHandle,
  { element, control, before }: ListOf,
  boxes: JSHandle<unknown>,
): Promise<OptionRefusal | undefined> {
  const safeTree =
    (await target.evaluate(isSafeOptionAncestors, await onSameLabel(target, element))) &&
    (await target.evaluate(isSafeOptionDescendants));
  if (!safeTree || (await namesCommand(target, before))) return "drawn_list";
  return wordsRefusal(target, control, boxes);
}

async function readTargetWords(
  targets: JSHandle<unknown>,
  index: number,
): Promise<readonly string[] | null> {
  const item = await targets.evaluateHandle(
    (list, idx) => (Array.isArray(list) ? list[idx] : null),
    index,
  );
  try {
    const el = item.asElement();
    if (el === null) return null;
    const labels = await el.evaluate(readAncestorLabels, null);
    const refs = await el.evaluate(readAncestorLabelledBy, true);
    const written = await writtenOf(el, "group");
    return labels === null || refs === null || written === "unread"
      ? null
      : [...labels, ...refs, ...written];
  } finally {
    await item.dispose();
  }
}

/** Checks whether any handle in `targets` (or its ancestors) carries sensitive or odd words. */
export async function handlesAreSensitive(
  targets: JSHandle<unknown>,
  control: Control,
): Promise<boolean> {
  const count = await targets.evaluate((list) => (Array.isArray(list) ? list.length : -1));
  if (count < 0) return true;
  const words: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const part = await readTargetWords(targets, i);
    if (part === null) return true;
    words.push(...part);
  }
  return isUnsafeOptionText([...words, ...wordsAbout(control)], []);
}

/**
 * Verifies an option is enabled, does not itself match an interactive control, and has no
 * interactive ancestor across open shadow roots (fail closed above 1000 steps). The label of its
 * field's native list counts as none, as the click event an option gets presses no control (click.ts).
 */
function isSafeOptionAncestors(node: unknown, ofList: boolean): boolean {
  const specs =
    "Element.getAttribute Element.matches Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host";
  const [getAttr, matches, slot, parent, rootOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof getAttr !== "function" ||
    typeof matches !== "function" ||
    typeof slot !== "function" ||
    typeof parent !== "function" ||
    typeof rootOf !== "function" ||
    typeof host !== "function"
  )
    return false;
  const disabled: unknown = Reflect.apply(getAttr, node, ["aria-disabled"]);
  if (typeof disabled === "string" && disabled.trim().toLowerCase() === "true") return false;
  const dangerous =
    (ofList ? "" : "label, ") +
    'button, a, area, iframe, object, embed, [role~="button" i], [role~="link" i], [role~="checkbox" i], [role~="radio" i], [role~="switch" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i], input[type=file i], input[type=checkbox i], input[type=radio i]';
  let at: unknown = node;
  for (let steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000) return false;
    if (Reflect.apply(matches, at, [dangerous]) === true) return false;
    const root: unknown = Reflect.apply(rootOf, at, []);
    const whole: unknown = Reflect.apply(rootOf, at, [{ composed: true }]);
    const around: unknown = root === whole ? null : Reflect.apply(host, root, []);
    at = Reflect.apply(slot, at, []) ?? Reflect.apply(parent, at, []) ?? around;
  }
  return true;
}

/**
 * Verifies an option contains no interactive descendant across open shadow roots and slotted
 * elements (`HTMLSlotElement.prototype.assignedElements`), failing closed above 2000 elements.
 */
function isSafeOptionDescendants(node: unknown): boolean {
  const specs =
    "Element.matches Element.namespaceURI Element.localName Element.children Element.shadowRoot DocumentFragment.children HTMLSlotElement.assignedElements";
  const [matches, nsGet, localGet, childrenOf, shadowOf, fragChildren, assignedEls] = specs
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
    typeof nsGet !== "function" ||
    typeof localGet !== "function" ||
    typeof childrenOf !== "function" ||
    typeof shadowOf !== "function" ||
    typeof fragChildren !== "function" ||
    typeof assignedEls !== "function"
  )
    return false;
  const dangerous =
    'button, a, area, label, iframe, object, embed, [role~="button" i], [role~="link" i], [role~="checkbox" i], [role~="radio" i], [role~="switch" i], input[type=submit i], input[type=image i], input[type=button i], input[type=reset i], input[type=file i], input[type=checkbox i], input[type=radio i]';
  const stack: unknown[] = [];
  const enqueue = (el: unknown) => {
    const shadow: unknown = Reflect.apply(shadowOf, el, []);
    const isSlot =
      Reflect.apply(nsGet, el, []) === "http://www.w3.org/1999/xhtml" &&
      Reflect.apply(localGet, el, []) === "slot";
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
    if (visited > 2000) return false;
    const next = stack.pop();
    if (Reflect.apply(matches, next, [dangerous]) === true) return false;
    enqueue(next);
  }
  return true;
}

/**
 * Reads an option's accessible word sources as separate raw strings (preserving odd characters
 * like U+FEFF): `aria-label`, `title`, `textContent`, `aria-labelledby`, and child `aria-label`/
 * `alt`/`title`. Fails closed (`null`) if prototypes fail or > 64 labeled descendants exist.
 * CSS pseudo-elements, slots, and deep shadow trees are additionally checked via `writtenOf`.
 */
function readOptionOwnWords(node: unknown): readonly string[] | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Node.nodeType Element.getAttribute Node.textContent Element.querySelectorAll Document.getElementById DocumentFragment.getElementById";
  const [oDoc, rOf, nType, gAttr, tOf, qAll, dId, fragId] = specs
    .split(" ")
    .map((spec): unknown => {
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
    typeof gAttr !== "function" ||
    typeof tOf !== "function" ||
    typeof qAll !== "function"
  )
    return null;
  const parts: string[] = [];
  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    // Trim only ASCII whitespace so odd characters (U+FEFF, U+2028, U+2029) stay visible to holdsOdd.
    const trimmed = raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
    if (trimmed !== "") parts.push(trimmed);
  };
  push(Reflect.apply(gAttr, node, ["aria-label"]));
  push(Reflect.apply(gAttr, node, ["title"]));
  push(Reflect.apply(tOf, node, []));
  const doc: unknown = Reflect.apply(oDoc, node, []);
  const root: unknown = Reflect.apply(rOf, node, []) ?? doc;
  const isFrag = root !== null && root !== undefined && Reflect.apply(nType, root, []) === 11;
  const idsRaw: unknown = Reflect.apply(gAttr, node, ["aria-labelledby"]);
  for (const id of typeof idsRaw === "string" ? idsRaw.trim().split(/\s+/).filter(Boolean) : []) {
    const found =
      (typeof fragId === "function" && isFrag ? Reflect.apply(fragId, root, [id]) : null) ??
      (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
    if (found !== null && found !== undefined) push(Reflect.apply(tOf, found, []));
  }
  const kids: unknown = Reflect.apply(qAll, node, ["[aria-label], [alt], [title]"]);
  const kidLen = typeof kids === "object" && kids ? Number(Reflect.get(kids, "length") ?? 0) : 0;
  if (kidLen > 64) return null;
  for (let i = 0; i < kidLen; i += 1) {
    const kid: unknown = typeof kids === "object" && kids ? Reflect.get(kids, i) : null;
    if (kid !== null && kid !== undefined) {
      push(Reflect.apply(gAttr, kid, ["aria-label"]));
      push(Reflect.apply(gAttr, kid, ["alt"]));
      push(Reflect.apply(gAttr, kid, ["title"]));
    }
  }
  return parts;
}

/**
 * Walks enclosing ancestors across open shadow roots to collect `<fieldset><legend>`,
 * `<table><caption>`, `<figure><figcaption>`, `<details><summary>`, container `aria-label`, and
 * `title` words. Given `boxes`, the lists an option was found in, starts above `node` and requires
 * an enclosing `[role~="listbox" i]` or one of them; given `null`, includes `node` itself for
 * pre-fill target checks.
 */
function readAncestorLabels(node: unknown, boxes: unknown): readonly string[] | null {
  const specs =
    "Element.getAttribute Node.textContent Element.matches Element.querySelector Element.assignedSlot Node.parentElement Node.getRootNode ShadowRoot.host";
  const [gAttr, tOf, mat, qOne, slot, par, rOf, host] = specs.split(" ").map((spec): unknown => {
    const [k = "", n = ""] = spec.split(".");
    const c: unknown = Reflect.get(globalThis, k);
    const p: unknown = typeof c === "function" ? Reflect.get(c, "prototype") : undefined;
    const d = typeof p === "object" && p ? Reflect.getOwnPropertyDescriptor(p, n) : undefined;
    return d?.get ?? d?.value;
  });
  if (
    typeof gAttr !== "function" ||
    typeof tOf !== "function" ||
    typeof mat !== "function" ||
    typeof qOne !== "function" ||
    typeof slot !== "function" ||
    typeof par !== "function" ||
    typeof rOf !== "function" ||
    typeof host !== "function"
  )
    return null;
  const groups: string[] = [];
  const push = (raw: unknown) => {
    const trimmed = typeof raw === "string" ? raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "") : "";
    if (trimmed !== "") groups.push(trimmed);
  };
  const stepUp = (el: unknown): unknown => {
    const r: unknown = Reflect.apply(rOf, el, []);
    const w: unknown = Reflect.apply(rOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(par, el, []) ??
      (r === w ? null : Reflect.apply(host, r, []))
    );
  };
  const captions = "fieldset>legend table>caption figure>figcaption details>summary".split(" ");
  const sel =
    'form, dialog, section, nav, aside, main, article, fieldset, table, figure, details, [role~="listbox" i], [role~="group" i], [role~="dialog" i], [role~="alertdialog" i], [role~="region" i], [role~="form" i], [role~="radiogroup" i], [role~="tabpanel" i], [role~="list" i], [role~="grid" i], [role~="treegrid" i], [role~="search" i], [role~="combobox" i]';
  const requireListbox = boxes !== null;
  const isBox = (at: unknown) =>
    Reflect.apply(mat, at, ['[role~="listbox" i]']) === true ||
    (Array.isArray(boxes) && boxes.includes(at));
  let foundListbox = !requireListbox;
  for (
    let at: unknown = requireListbox ? stepUp(node) : node, steps = 0;
    at !== null && at !== undefined;
    steps += 1, at = stepUp(at)
  ) {
    if (steps > 64) return null;
    if (isBox(at)) foundListbox = true;
    const hit = captions.find((one) => Reflect.apply(mat, at, [one.split(">")[0]]) === true);
    const child: unknown = hit ? Reflect.apply(qOne, at, [`:scope > ${hit.split(">")[1]}`]) : null;
    if (child !== null && child !== undefined) push(Reflect.apply(tOf, child, []));
    if ((!requireListbox && at === node) || Reflect.apply(mat, at, [sel]) === true)
      push(Reflect.apply(gAttr, at, ["aria-label"]));
    push(Reflect.apply(gAttr, at, ["title"]));
  }
  return foundListbox ? groups : null;
}

/**
 * Walks enclosing ancestors across open shadow roots to resolve `aria-labelledby` text on native
 * and ARIA container landmarks (`DocumentFragment.prototype.getElementById` guarded by
 * `nodeType === 11`). When `includeSelf` is `true`, inspects `node` itself too.
 */
function readAncestorLabelledBy(node: unknown, includeSelf = false): readonly string[] | null {
  const specs =
    "Node.ownerDocument Node.getRootNode Node.nodeType Element.getAttribute Node.textContent Element.matches Element.assignedSlot Node.parentElement ShadowRoot.host Document.getElementById DocumentFragment.getElementById";
  const [oDoc, rOf, nType, gAttr, tOf, mat, slot, par, host, dId, fragId] = specs
    .split(" ")
    .map((spec): unknown => {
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
    typeof gAttr !== "function" ||
    typeof tOf !== "function" ||
    typeof mat !== "function" ||
    typeof slot !== "function" ||
    typeof par !== "function" ||
    typeof host !== "function"
  )
    return null;
  const groups: string[] = [];
  const stepUp = (el: unknown): unknown => {
    const r: unknown = Reflect.apply(rOf, el, []);
    const w: unknown = Reflect.apply(rOf, el, [{ composed: true }]);
    return (
      Reflect.apply(slot, el, []) ??
      Reflect.apply(par, el, []) ??
      (r === w ? null : Reflect.apply(host, r, []))
    );
  };
  const sel =
    'form, dialog, section, nav, aside, main, article, fieldset, table, figure, details, [role~="listbox" i], [role~="group" i], [role~="dialog" i], [role~="alertdialog" i], [role~="region" i], [role~="form" i], [role~="radiogroup" i], [role~="tabpanel" i], [role~="list" i], [role~="grid" i], [role~="treegrid" i], [role~="search" i], [role~="combobox" i]';
  let at: unknown = includeSelf ? node : stepUp(node);
  for (let steps = 0; at; steps += 1, at = stepUp(at)) {
    if (steps > 64) return null;
    if (!(includeSelf && at === node) && Reflect.apply(mat, at, [sel]) !== true) continue;
    const raw: unknown = Reflect.apply(gAttr, at, ["aria-labelledby"]);
    if (typeof raw !== "string" || raw.trim() === "") continue;
    const doc: unknown = Reflect.apply(oDoc, at, []);
    const root: unknown = Reflect.apply(rOf, at, []) ?? doc;
    const isFrag = Boolean(root) && Reflect.apply(nType, root, []) === 11;
    for (const id of raw.trim().split(/\s+/)) {
      const hit =
        (typeof fragId === "function" && isFrag ? Reflect.apply(fragId, root, [id]) : null) ??
        (typeof dId === "function" && doc ? Reflect.apply(dId, doc, [id]) : null);
      const text: unknown = hit ? Reflect.apply(tOf, hit, []) : "";
      const kept = typeof text === "string" ? text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "") : "";
      if (kept !== "") groups.push(kept);
    }
  }
  return groups;
}
