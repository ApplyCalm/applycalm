// The words a page wrote for a field, which the guard reads for an odd character as the page
// wrote them, before Playwright's read cleans them (ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";

// The roles Playwright names by what they hold (Playwright 1.65).
const FROM_CONTENT = new Set([
  "button",
  "cell",
  "checkbox",
  "columnheader",
  "gridcell",
  "heading",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "row",
  "rowheader",
  "switch",
  "tab",
  "tooltip",
  "treeitem",
]);

/** The tags the walk on the page reads by name, each with what it reads of them. */
const TAGS = {
  // Where an id names an element, by the name of the root's node.
  scopes: [
    ["#DOCUMENT", "Document"],
    ["#DOCUMENT-FRAGMENT", "DocumentFragment"],
  ],
  // The elements a label names, by their name in HTML's namespace, which alone gives an element
  // its kind, each with the kind whose prototype holds its labels.
  labelled: [
    ["input", "HTMLInputElement"],
    ["select", "HTMLSelectElement"],
    ["textarea", "HTMLTextAreaElement"],
    ["button", "HTMLButtonElement"],
  ],
  // The elements a first child of a tag names.
  captioned: [
    ["FIELDSET", "legend"],
    ["TABLE", "caption"],
  ],
} as const;

/** What the walk on the page is told: whether a node is named by its text, and the tags. */
interface Asked {
  readonly ownText: boolean;
  readonly tags: typeof TAGS;
}

const readTexts = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** What names a node on its page: the words of attributes, and the nodes whose text names it. */
interface Naming {
  readonly said: readonly string[];
  readonly roots: readonly unknown[];
}

/**
 * What names `node` and each group around it: its own text when asked, a <select>'s options, and
 * for it and each element around it, through a slot and out of a shadow root, its aria-label,
 * title, alt and label, the nodes its aria-labelledby names, its labels, and a fieldset's legend
 * or a table's caption. Nothing when the page hid a method or the walk does not end. It runs in
 * the page, so it calls nothing outside.
 */
function namingOnPage(node: unknown, { ownText, tags }: Asked): Naming | undefined {
  let unread = false;
  // A form's field named as a property hides the form's own, so each is read from the prototype.
  const method = (kind: string, name: string, needed = true) => {
    const made: unknown = Reflect.get(globalThis, kind);
    const shape: unknown = typeof made === "function" ? Reflect.get(made, "prototype") : undefined;
    const own =
      typeof shape === "object" && shape !== null
        ? Reflect.getOwnPropertyDescriptor(shape, name)
        : undefined;
    const found: unknown = own?.get ?? own?.value;
    unread ||= needed && typeof found !== "function";
    return (on: unknown, ...args: unknown[]): unknown =>
      typeof found === "function" ? Reflect.apply(found, on, args) : undefined;
  };
  // A list with no length the page gave is unread, and so is one longer than the walk reads.
  const listOf = (list: unknown): unknown[] => {
    if (typeof list !== "object" || list === null) return [];
    const length: unknown = Reflect.get(list, "length");
    unread ||= typeof length !== "number" || length > 100_000;
    const count = typeof length === "number" && length <= 100_000 ? length : 0;
    return Array.from({ length: count }, (_, index): unknown => Reflect.get(list, index));
  };
  const [attribute, tagOf, rootOf, host, slot, parent, query, localOf, spaceOf, reflected] = [
    method("Element", "getAttribute"),
    method("Node", "nodeName"),
    method("Node", "getRootNode"),
    method("ShadowRoot", "host"),
    method("Element", "assignedSlot"),
    method("Node", "parentElement"),
    method("Element", "querySelector"),
    method("Element", "localName"),
    method("Element", "namespaceURI"),
    method("Element", "ariaLabelledByElements", false),
  ];
  const tag = (of: unknown) => String(tagOf(of)).toUpperCase();
  // A tag may read "INPUT" on an element of no input's kind, whose labels the page cannot give.
  const html = (of: unknown) => (spaceOf(of) === "http://www.w3.org/1999/xhtml" ? localOf(of) : "");
  const [scopes, labelled, captioned] = [tags.scopes, tags.labelled, tags.captioned].map(
    (pairs) => new Map<string, string>(pairs),
  );
  const said: unknown[] = [];
  const roots: unknown[] = ownText ? [node] : [];
  if (html(node) === "select") roots.push(...listOf(method("HTMLSelectElement", "options")(node)));
  for (let at: unknown = node, steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000 || unread) return undefined;
    said.push(...["aria-label", "title", "alt", "label"].map((name) => attribute(at, name)));
    const root = rootOf(at);
    const scope = scopes?.get(tag(root));
    const byId = scope === undefined ? () => null : method(scope, "getElementById");
    const ids: unknown = attribute(at, "aria-labelledby");
    const named = typeof ids === "string" ? ids.split(/\s+/).filter((id) => id !== "") : [];
    roots.push(...named.map((id) => byId(root, id)), ...listOf(reflected(at)));
    const kind = labelled?.get(String(html(at)));
    if (kind !== undefined) roots.push(...listOf(method(kind, "labels")(at)));
    const first = captioned?.get(tag(at));
    roots.push(first === undefined ? null : query(at, `:scope > ${first}`));
    const whole = rootOf(at, { composed: true });
    at = slot(at) ?? parent(at) ?? (root === whole ? null : host(root));
  }
  const words = said.filter((each): each is string => typeof each === "string" && each !== "");
  return unread ? undefined : { said: words, roots };
}

/**
 * The words of `naming`: each attribute's, and each root's text as one, with its elements'
 * aria-label, title, alt and label, its shadow roots', and no field's value. Nothing when the page
 * hid a method or the words pass 100,000 nodes and characters. It runs in the page, so it calls
 * nothing outside.
 */
function textsOnPage(naming: Naming | undefined): string[] | undefined {
  if (naming === undefined) return undefined;
  let unread = false;
  const method = (kind: string, name: string) => {
    const made: unknown = Reflect.get(globalThis, kind);
    const shape: unknown = typeof made === "function" ? Reflect.get(made, "prototype") : undefined;
    const own =
      typeof shape === "object" && shape !== null
        ? Reflect.getOwnPropertyDescriptor(shape, name)
        : undefined;
    const found: unknown = own?.get ?? own?.value;
    unread ||= typeof found !== "function";
    return (on: unknown, ...args: unknown[]): unknown =>
      typeof found === "function" ? Reflect.apply(found, on, args) : undefined;
  };
  // A list with no length the page gave is unread, and so is one longer than the walk reads.
  const listOf = (list: unknown): unknown[] => {
    if (typeof list !== "object" || list === null) return [];
    const length: unknown = Reflect.get(list, "length");
    unread ||= typeof length !== "number" || length > 100_000;
    const count = typeof length === "number" && length <= 100_000 ? length : 0;
    return Array.from({ length: count }, (_, index): unknown => Reflect.get(list, index));
  };
  const [attribute, kindOf, tagOf, valueOf, childrenOf, shadowOf] = [
    method("Element", "getAttribute"),
    method("Node", "nodeType"),
    method("Node", "nodeName"),
    method("Node", "nodeValue"),
    method("Node", "childNodes"),
    method("Element", "shadowRoot"),
  ];
  // A field's value is the person's or the page's answer, and a script or a style holds no words.
  const skipped = new Set(["INPUT", "SELECT", "TEXTAREA", "SCRIPT", "STYLE"]);
  const texts = [...naming.said];
  let budget = 100_000;
  for (const root of naming.roots.filter((each) => each !== null && each !== undefined)) {
    const parts: string[] = [];
    const stack: unknown[] = [root];
    while (stack.length > 0 && budget > 0) {
      if (unread) return undefined;
      const at = stack.pop();
      budget -= 1;
      const kind = kindOf(at);
      const value: unknown = kind === 3 ? valueOf(at) : undefined;
      if (typeof value === "string") parts.push(value);
      const inside = kind === 1 || kind === 11;
      if (!inside || (at !== root && skipped.has(String(tagOf(at)).toUpperCase()))) continue;
      const names = kind === 1 ? ["aria-label", "title", "alt", "label"] : [];
      const named = names.map((name) => attribute(at, name));
      texts.push(...named.filter((each): each is string => typeof each === "string"));
      const below = [kind === 1 ? shadowOf(at) : undefined, ...listOf(childrenOf(at))];
      stack.push(...below.toReversed().filter((each) => each !== null && each !== undefined));
    }
    const text = parts.join("");
    texts.push(text);
    budget -= text.length;
  }
  return unread || budget <= 0 ? undefined : texts.filter((words) => words !== "");
}

/**
 * The words the page wrote for `element` and the groups around it, which the read shows as
 * `role`, or `unread` when the page kept them from the guard.
 */
export async function writtenOf(
  element: ElementHandle,
  role: string,
): Promise<readonly string[] | "unread"> {
  const asked: Asked = { ownText: FROM_CONTENT.has(role), tags: TAGS };
  const naming = await element.evaluateHandle(namingOnPage, asked);
  try {
    const texts: unknown = await naming.evaluate(textsOnPage);
    return texts === undefined ? "unread" : readTexts(texts);
  } finally {
    await naming.dispose();
  }
}
