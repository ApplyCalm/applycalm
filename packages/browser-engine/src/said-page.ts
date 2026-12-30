// Reads what a page's document shows a person after a form was sent (outcome.ts): its words, the
// fields it still asks for and its buttons. It runs in the page and reads no value of any field.
import type { Kit } from "./written.ts";

/** What the reading needs of a kit, which each world the reading runs in gives its own of. */
export type Reads = Pick<Kit, "call" | "listOf"> & { readonly state: { readonly unread: boolean } };

/**
 * How the person pressed, which tells where to look for the button: under the pointer, or at the
 * focus. The focus of a page whose form the guard held may stand in the field that made it send.
 */
export type PressedBy = "pointer" | "enter" | "space" | "held";

/** The channel a frame tells the app on what it showed as a press landed in it. */
export const PRESS_SAID = "press-said";
/** The channel a frame tells the app on that the browser read the fields of a form there. */
export const FORM_READ = "form-read";

const CONTROL =
  "button, input[type=submit], input[type=button], input[type=image], input[type=reset], a, summary, [role=button]";
// The buttons that send their form, as Enter in a field of it presses the first of them.
const SENDS = "button:not([type=button], [type=reset]), input[type=submit], input[type=image]";
const FIELDS =
  "input, select, textarea, [role=combobox], [role=textbox], [contenteditable=''], [contenteditable=true]";
const BUTTONS = "button, input[type=submit], input[type=button], [role=button]";
// Kinds of `<input>` that ask for no answer in words, or that are read apart.
const OTHER = "hidden search submit button reset image checkbox file password color range".split(
  " ",
);

// The kinds of element that know their form, which may stand elsewhere in the page.
const OWNED = [
  ["input", "HTMLInputElement"],
  ["button", "HTMLButtonElement"],
  ["select", "HTMLSelectElement"],
  ["textarea", "HTMLTextAreaElement"],
] as const;

export const SELECTORS = {
  control: CONTROL,
  sends: SENDS,
  fields: FIELDS,
  buttons: BUTTONS,
  other: OTHER,
  owned: OWNED,
};

type Kind = "Document" | "DocumentFragment";

/** Finds and reads what the page shows, in its open shadow roots too. */
export interface Finder {
  readonly kit: Reads;
  readonly roots: readonly { readonly root: unknown; readonly kind: Kind }[];
  readonly found: (selector: string) => unknown[];
  readonly said: (of: unknown, name: string) => string;
  readonly seen: (of: unknown) => boolean;
  readonly isHtml: (of: unknown) => boolean;
  readonly words: (of: unknown) => string;
  /** The words of a button, those the page puts in its slots from outside its shadow root too. */
  readonly label: (of: unknown) => string;
}

export function finderOnPage(kit: Reads): Finder {
  const { call, listOf } = kit;
  const page: unknown = Reflect.get(globalThis, "document");
  const roots: { readonly root: unknown; readonly kind: Kind }[] = [
    { root: page, kind: "Document" },
  ];
  // A list gives the roots added while it is read too.
  for (const { root, kind } of roots)
    for (const each of listOf(call(kind, "querySelectorAll", root, "*"))) {
      const shadow = call("Element", "shadowRoot", each);
      if (shadow !== null && shadow !== undefined)
        roots.push({ root: shadow, kind: "DocumentFragment" });
    }
  const found = (selector: string): unknown[] =>
    roots.flatMap(({ root, kind }) => listOf(call(kind, "querySelectorAll", root, selector)));
  const said = (of: unknown, name: string): string => {
    const value = call("Element", "getAttribute", of, name);
    return typeof value === "string" ? value.trim() : "";
  };
  const seen = (of: unknown): boolean =>
    call("Element", "checkVisibility", of, { visibilityProperty: true, opacityProperty: true }) ===
    true;
  const isHtml = (of: unknown) =>
    call("Element", "namespaceURI", of) === "http://www.w3.org/1999/xhtml";
  const words = (of: unknown): string => {
    const text = isHtml(of) ? call("HTMLElement", "innerText", of) : "";
    return typeof text === "string" ? text : "";
  };
  const styleOf = (of: unknown, name: string): unknown => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const style: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [of]) : undefined;
    return call("CSSStyleDeclaration", "getPropertyValue", style, name);
  };
  // A slot has no box of its own, so what stands in it shows where the box around the slot does.
  const hasBox = (of: unknown): boolean => {
    if (styleOf(of, "display") !== "contents")
      return (
        styleOf(of, "content-visibility") !== "hidden" &&
        call("Element", "checkVisibility", of, { opacityProperty: true }) === true
      );
    const around = call("Node", "parentElement", of);
    const root = around === null ? call("Node", "getRootNode", of) : null;
    return hasBox(around ?? call("ShadowRoot", "host", root));
  };
  const shows = (of: unknown): boolean => styleOf(of, "visibility") === "visible" && hasBox(of);
  // An SVG may hold an element of that name too, which is no slot.
  const slotsIn = (of: unknown): unknown[] =>
    listOf(call("Element", "querySelectorAll", of, "slot")).filter(isHtml);
  // The words of an element leave out what stands in a slot of it, though a person sees it there.
  const put = (slot: unknown): string[] =>
    (shows(slot) ? listOf(call("HTMLSlotElement", "assignedNodes", slot)) : []).flatMap((each) => {
      if (call("Node", "nodeType", each) !== 1) return String(call("Node", "textContent", each));
      if (isHtml(each) && call("Element", "matches", each, "slot") === true) return put(each);
      return shows(each) ? label(each) : [];
    });
  const label = (of: unknown): string =>
    [words(of), ...slotsIn(of).flatMap(put)]
      .map((each) => each.trim())
      .filter((each) => each !== "")
      .join(" ");
  return { kit, roots, found, said, seen, isHtml, words, label };
}

/**
 * Everything the frame shows, as `PageSaid` names it, or nothing when the page hides a part. `on` is
 * the element a press lands on and each around it, in shadow roots too, when the reading is of it.
 */
export function saidOnPage(
  { kit, roots, found, said, seen, isHtml, words, label }: Finder,
  by: PressedBy,
  selectors: typeof SELECTORS,
  on?: readonly unknown[],
): unknown {
  const { call, listOf, state } = kit;
  const kindOf = (of: unknown) => said(of, "type").toLowerCase();
  const nameOf = (of: unknown) =>
    said(of, "aria-label") ||
    label(of) ||
    said(of, "value") ||
    said(of, "alt") ||
    // The name a browser gives such a button that has none.
    (kindOf(of) === "submit" ? "Submit" : "");
  const tops = roots.flatMap(({ root, kind }) =>
    kind === "Document"
      ? (call("Document", "body", root) ?? [])
      : listOf(call("DocumentFragment", "children", root)),
  );
  const asks = found(selectors.fields).filter(seen);
  const names = asks
    .filter((each) => !selectors.other.includes(kindOf(each)))
    .map((each) => said(each, "name") || said(each, "id") || said(each, "aria-label"));
  // A drawn upload button hides its input, whose place in the page still shows.
  const file = found("input[type=file]").some((each) => {
    const around = call("Node", "parentElement", each);
    return seen(each) || (around !== null && around !== undefined && seen(around));
  });
  const secret = asks.some(
    (each) => kindOf(each) === "password" || said(each, "autocomplete").includes("one-time-code"),
  );
  const under = roots.flatMap(({ root, kind }) =>
    by === "pointer"
      ? listOf(call(kind, "querySelectorAll", root, ":hover")).slice(-1)
      : (call(kind === "Document" ? "Document" : "ShadowRoot", "activeElement", root) ?? []),
  );
  const at = on?.[0] ?? under.at(-1);
  const near = (of: unknown, selector: string) =>
    of === undefined || of === null ? null : call("Element", "closest", of, selector);
  // A label the page gives a button from outside its shadow root is in no element of the button.
  const isControl = (of: unknown) => call("Element", "matches", of, selectors.control) === true;
  const control = on?.find(isControl) ?? near(at, selectors.control);
  const formOf = (of: unknown): unknown => {
    // The page may be XHTML, whose tag names keep their case.
    const name = isHtml(of) ? call("Element", "localName", of) : "";
    const kind = selectors.owned.find(([tag]) => tag === name)?.[1];
    return (kind === undefined ? near(of, "form") : call(kind, "form", of)) ?? null;
  };
  // Enter in a box of one line presses the form's own button, wherever the page puts it.
  const lines = { pointer: "", space: "", enter: "input", held: selectors.fields }[by];
  const form = control === null && lines !== "" ? formOf(near(at, lines)) : null;
  // An SVG in the form may hold an element of a button's name, which sends nothing.
  const sends = (each: unknown) => isHtml(each) && formOf(each) === form;
  const pressed = control ?? (form === null ? null : found(selectors.sends).find(sends));
  const result = {
    text: tops.map(words).join("\n"),
    fields: [...new Set(names.filter((name) => name !== "")), ...names.filter((name) => !name)],
    password: secret,
    file,
    invalid: found("[aria-invalid=true]").some(seen),
    buttons: found(selectors.buttons).filter(seen).map(nameOf),
    pressed: pressed === null || pressed === undefined ? "" : nameOf(pressed),
  };
  return state.unread ? undefined : result;
}
