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

/** The tags and attributes the walk on the page reads by name, each with what it reads of them. */
const TAGS = {
  // The elements a label names, by their name in HTML's namespace, which alone gives an element
  // its kind, each with the kind whose prototype holds its labels.
  labelled: [
    ["input", "HTMLInputElement"],
    ["select", "HTMLSelectElement"],
    ["textarea", "HTMLTextAreaElement"],
    ["button", "HTMLButtonElement"],
    ["output", "HTMLOutputElement"],
    ["meter", "HTMLMeterElement"],
    ["progress", "HTMLProgressElement"],
  ],
  // The elements a first child of a tag names: a fieldset's legend, a table's caption, a figure's
  // caption and a drawing's title.
  captioned: [
    ["FIELDSET", "legend"],
    ["TABLE", "caption"],
    ["FIGURE", "figcaption"],
    ["SVG", "title"],
  ],
  // The attributes Playwright may take an element's name from.
  said: ["aria-label", "title", "alt", "label", "summary", "placeholder", "xlink:title"],
  // The attributes Playwright takes the value of a range inside another element's name from. A
  // field's own value is its answer, which a page may copy into its value attribute, so the field's
  // is not read, nor is the value of an element of another role, as an option's, which none shows.
  valued: ["aria-valuetext", "aria-valuenow", "value"],
  // The elements that may stand in a name by their value or what they hold before their aria-label.
  holding: ["input", "textarea", "select", "datalist", "optgroup", "option", "meter", "progress"],
  // The roles Playwright reads a value of as a range's.
  ranges: ["progressbar", "scrollbar", "slider", "spinbutton", "meter"],
  // The elements Playwright takes no words from.
  ignored: ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"],
} as const;

type Tags = typeof TAGS;

/**
 * What the walk on the page is told: whether the field is named by what it holds, whether it is a
 * list, whose options and their groups the walk reads as it reads a select's, and the tags.
 */
interface Asked {
  readonly ownText: boolean;
  readonly list: boolean;
  /** Whether it reads the element alone, with none around it, and the text that a label hides. */
  readonly alone: boolean;
  readonly tags: Tags;
}

/**
 * What the steps of the walk on the page share. Each step runs in the page, so it calls nothing
 * outside, and reads at most 100,000 nodes and characters, past which the words are unread.
 */
export interface Kit {
  /** Calls a method or getter of a kind of node as its prototype holds it. */
  readonly call: (kind: string, name: string, on: unknown, ...args: unknown[]) => unknown;
  /** The items of a list the page gave, each one read. */
  readonly listOf: (list: unknown) => unknown[];
  /** Counts `reads` against the reads the walk makes at most. */
  readonly charge: (reads: number) => void;
  /** Keeps `words` when the page gave a string, each character one read. */
  readonly keep: (words: unknown) => void;
  /** The elements an attribute of `element` names by their ids. */
  readonly idRefs: (element: unknown, name: string) => unknown[];
  /** The elements whose words name `element` in place of its own. */
  readonly labelledBy: (element: unknown) => unknown[];
  readonly state: { unread: boolean; budget: number; readonly texts: string[] };
}

/** A node whose words name the field or a group around it, and whether it is the field's label. */
type Root = readonly [node: unknown, label: boolean];

/** Where a step of the walk stands: the node it reads from, and the field. */
interface Place {
  readonly root: unknown;
  readonly label: boolean;
  readonly field: unknown;
  readonly roots: Root[];
}

/** What a node gives the words of the node they are read from, in order: words and nodes. */
type Step = (node: unknown, place: Place) => unknown[];

/** What stands for an element of `kind` inside a name: its words, or the nodes it shows. */
type Inner = (node: unknown, kind: string, place: Place) => unknown[];

/** The words a CSS `content` gives an element or a pseudo-element, and whether it is a block. */
export type Css = (
  element: unknown,
  pseudo: string | null,
) => { readonly words: string; readonly block: boolean };

const readTexts = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** The methods every step of the walk shares, with its count of reads. */
export function kitOnPage(): Kit {
  const state: Kit["state"] = { unread: false, budget: 100_000, texts: [] };
  // A form's field named as a property hides the form's own, so each is read from the prototype.
  const find = (kind: string, name: string, needed = true): unknown => {
    const made: unknown = Reflect.get(globalThis, kind);
    const shape: unknown = typeof made === "function" ? Reflect.get(made, "prototype") : undefined;
    const own =
      typeof shape === "object" && shape !== null
        ? Reflect.getOwnPropertyDescriptor(shape, name)
        : undefined;
    const method: unknown = own?.get ?? own?.value;
    state.unread ||= needed && typeof method !== "function";
    return method;
  };
  const apply = (method: unknown, on: unknown, args: unknown[]): unknown => {
    if (typeof method !== "function" || on === null || on === undefined) return undefined;
    try {
      return Reflect.apply(method, on, args);
    } catch {
      // A node that is not of the method's kind is one the walk cannot read, so it reads none.
      state.unread = true;
      return undefined;
    }
  };
  const call = (kind: string, name: string, on: unknown, ...args: unknown[]): unknown =>
    apply(find(kind, name), on, args);
  const charge = (reads: number): void => {
    state.budget -= reads;
    state.unread ||= !(state.budget >= 0);
  };
  // A list with no length the page gave is unread, and so is one longer than the walk reads.
  const listOf = (list: unknown): unknown[] => {
    if (typeof list !== "object" || list === null) return [];
    const length: unknown = Reflect.get(list, "length");
    const fits = typeof length === "number" && Number.isInteger(length) && length >= 0;
    charge(fits ? length : Infinity);
    if (!fits || state.unread) return [];
    return Array.from({ length }, (_, at): unknown => Reflect.get(list, at));
  };
  const keep = (words: unknown): void => {
    if (typeof words !== "string") return;
    charge(words.length);
    if (words !== "") state.texts.push(words);
  };
  // Ids split as Playwright's name splits them and as its read's tree does, in the element's root,
  // and from a shadow root in its document too, where the read's tree finds what aria-owns names.
  const idRefs = (element: unknown, name: string): unknown[] => {
    const ids = call("Element", "getAttribute", element, name);
    if (typeof ids !== "string") return [];
    charge(ids.length);
    const root = call("Node", "getRootNode", element);
    // A root that is neither a document nor a fragment is one the walk cannot read.
    const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
    const each = new Set([...ids.split(/[\t\n\f\r ]+/), ...ids.split(/\s+/)]);
    const scopes = kind === "Document" ? [] : [call("Node", "ownerDocument", element)];
    const byId = (id: string) => scopes.map((doc) => call("Document", "getElementById", doc, id));
    return [...each].flatMap((id) =>
      id === "" ? [] : [call(kind, "getElementById", root, id), ...byId(id)],
    );
  };
  const labelledBy = (element: unknown): unknown[] => [
    ...listOf(apply(find("Element", "ariaLabelledByElements", false), element, [])),
    ...idRefs(element, "aria-labelledby"),
  ];
  return { call, listOf, charge, keep, idRefs, labelledBy, state };
}

/**
 * The elements whose aria-owns names each id, which the read puts around the element of that id,
 * in the document of `node` and in every shadow root the read opens.
 */
function ownersOnPage(node: unknown, kit: Kit): Map<string, unknown[]> {
  const owners = new Map<string, unknown[]>();
  const scopes: unknown[] = [kit.call("Node", "ownerDocument", node)];
  for (const [at, scope] of scopes.entries()) {
    const kind = at === 0 ? "Document" : "DocumentFragment";
    for (const element of kit.listOf(kit.call(kind, "querySelectorAll", scope, "*"))) {
      if (kit.state.unread) return owners;
      const shadow = kit.call("Element", "shadowRoot", element);
      if (shadow !== null && shadow !== undefined) scopes.push(shadow);
      const ids = kit.call("Element", "getAttribute", element, "aria-owns");
      if (typeof ids !== "string") continue;
      kit.charge(ids.length);
      if (kit.state.unread) return owners;
      // Each id once, its owner added in place, so a list that repeats one id costs its length.
      for (const id of new Set(ids.split(/\s+/))) {
        const each = owners.get(id) ?? [];
        each.push(element);
        owners.set(id, each);
      }
    }
  }
  return owners;
}

/**
 * What names `node` and each group around it, through a slot, out of a shadow root and up to an
 * element that owns it by aria-owns: each attribute Playwright reads, kept, and the nodes whose
 * words name them: the field's text when asked, a list's options, the elements aria-labelledby
 * names, labels, and a fieldset's legend, a table's caption, a figure's caption or a drawing's title.
 */
function namingOnPage(
  node: unknown,
  { kit, owners, asked }: { kit: Kit; owners: Map<string, unknown[]>; asked: Asked },
): Root[] {
  const { call, listOf, keep, charge, labelledBy, state } = kit;
  // A tag may read "INPUT" on an element of no input's kind, whose labels the page cannot give.
  const html = (of: unknown): string =>
    call("Element", "namespaceURI", of) === "http://www.w3.org/1999/xhtml"
      ? String(call("Element", "localName", of))
      : "";
  const labelled = new Map<string, string>(asked.tags.labelled);
  const captioned = new Map<string, string>(asked.tags.captioned);
  const roots: Root[] =
    asked.ownText || asked.list || html(node) === "select" ? [[node, false]] : [];
  const seen = new Set<unknown>();
  const queue: unknown[] = [node];
  for (const element of queue) {
    if (state.unread) break;
    if (element === null || element === undefined || seen.has(element)) continue;
    seen.add(element);
    charge(1);
    for (const name of asked.tags.said) keep(call("Element", "getAttribute", element, name));
    // A button input is named by its value, a field's own or a group's around it.
    const input = html(element) === "input" ? call("HTMLInputElement", "type", element) : "";
    if (["button", "submit", "reset"].includes(String(input)))
      keep(call("HTMLInputElement", "value", element));
    for (const target of labelledBy(element)) roots.push([target, false]);
    const kind = labelled.get(html(element));
    const labels = kind === undefined ? [] : listOf(call(kind, "labels", element));
    for (const label of labels) roots.push([label, element === node]);
    // A summary is named by what it holds, and an element of a drawing by its own title.
    if (html(element) === "summary") roots.push([element, false]);
    const drawn = call("Element", "namespaceURI", element) === "http://www.w3.org/2000/svg";
    const tag = String(call("Node", "nodeName", element)).toUpperCase();
    const first = captioned.get(tag) ?? (drawn ? "title" : undefined);
    if (first !== undefined)
      roots.push([call("Element", "querySelector", element, `:scope > ${first}`), false]);
    if (asked.alone) break;
    const root = call("Node", "getRootNode", element);
    const whole = call("Node", "getRootNode", element, { composed: true });
    const host = root === whole ? null : call("ShadowRoot", "host", root);
    queue.push(
      call("Element", "assignedSlot", element) ?? call("Node", "parentElement", element) ?? host,
    );
    // The read puts an element under its owner only where the document's lookup of its id finds it.
    const id = call("Element", "getAttribute", element, "id");
    if (typeof id === "string") charge(id.length);
    const ownerDocument = call("Node", "ownerDocument", element);
    const owned =
      typeof id === "string" && call("Document", "getElementById", ownerDocument, id) === element;
    for (const owner of (owned && owners.get(id)) || []) queue.push(owner);
  }
  return roots.filter(([each]) => each !== null && each !== undefined);
}

/** The words of an element's CSS `content` and its pseudo-elements', as Playwright reads them. */
export function cssOnPage(_: unknown, kit: Kit): Css {
  return (element, pseudo) => {
    // The window holds the method itself, not its prototype. A page that hides it, or gives back
    // something not a style, keeps a style sheet's words from the guard, so the field is unread.
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const style: unknown =
      typeof computed === "function"
        ? Reflect.apply(computed, globalThis, [element, pseudo])
        : undefined;
    kit.state.unread ||= typeof style !== "object" || style === null;
    const value = (name: string): string =>
      String(kit.call("CSSStyleDeclaration", "getPropertyValue", style, name));
    const content = value("content");
    kit.charge(content.length);
    // A string, or attr() naming an attribute, each a part of what the content writes.
    const parts = Array.from(
      content.matchAll(/"((?:[^"\\]|\\[\S\s])*)"|attr\(\s*([^\s),]+)/g),
      ([, quoted, named]) =>
        quoted === undefined
          ? kit.call("Element", "getAttribute", element, named ?? "")
          : quoted.replaceAll(
              /\\(?:([\dA-Fa-f]{1,6})[\t\n\f\r ]?|([\S\s]))/g,
              (_all, hex: unknown, other: unknown) => {
                if (typeof hex !== "string") return other === "\n" ? "" : String(other);
                // A code point no text may hold reads as the replacement character.
                const code = Number.parseInt(hex, 16);
                const fits = code > 0 && code <= 0x10_ff_ff && (code < 0xd8_00 || code > 0xdf_ff);
                return String.fromCodePoint(fits ? code : 0xff_fd);
              },
            ),
    );
    const words = parts.map((each) => (typeof each === "string" ? each : "")).join("");
    kit.charge(words.length);
    return { words, block: value("display") !== "inline" };
  };
}

/**
 * What stands for an element inside a name, as Playwright reads it: its aria-label, an image's alt
 * or a field's value, else through a slot the nodes it shows, or its children a slot does not
 * show, a shadow root's and the elements it owns by aria-owns. Inside a list the walk reads every
 * element, since the guard checks every option and group of a list (Question 91).
 */
function innerOnPage(_: unknown, { kit, asked }: { kit: Kit; asked: Asked }): Inner {
  const { call, listOf, idRefs } = kit;
  const { alone, list, tags } = asked;
  const said = (node: unknown, name: string): string | undefined => {
    const words = call("Element", "getAttribute", node, name);
    return typeof words === "string" && words.trim() !== "" ? words : undefined;
  };
  const slotOf = (child: unknown): unknown => {
    const type = call("Node", "nodeType", child);
    if (type === 1) return call("Element", "assignedSlot", child);
    return type === 3 ? call("Text", "assignedSlot", child) : null;
  };
  return (node, kind, place) => {
    const type = kind === "input" ? String(call("HTMLInputElement", "type", node)) : "";
    const image = kind === "img" || kind === "area" || type === "image";
    // The field's own value names it only when it is a button's; else it is the answer.
    const whole = node === place.field && node === place.root;
    // Playwright reads a role in small letters, and an input of a text box's or a list's role by
    // its value, whatever its type.
    const role = call("Element", "getAttribute", node, "role");
    const roles = typeof role === "string" ? role.toLowerCase().split(/\s+/) : [];
    const typed = roles.some((each) =>
      ["textbox", "searchbox", "combobox", "listbox"].includes(each),
    );
    const valued =
      kind === "textarea" ||
      (kind === "input" && (typed || !["file", "checkbox", "radio", "image"].includes(type)));
    const named = !whole || ["button", "submit", "reset"].includes(type);
    const value =
      valued && named
        ? call(kind === "input" ? "HTMLInputElement" : "HTMLTextAreaElement", "value", node)
        : undefined;
    const words = [
      said(node, "aria-label"),
      image ? said(node, "alt") : undefined,
      typeof value === "string" ? value : undefined,
    ].filter((each) => each !== undefined);
    // A text box inside a name stands by all its text, a style's too, as Playwright reads it, and by
    // what it holds, as a role's first word Playwright knows may name it, as "button textbox" does.
    const box = roles.includes("textbox") || roles.includes("searchbox");
    const text =
      box && !valued && node !== place.field ? [call("Node", "textContent", node), " "] : [];
    // A field, a list, its group or option, a meter, or an element of a role the page gives, may
    // stand in a name by its value or what it holds before its aria-label, so the walk reads all.
    const holds =
      alone ||
      (list && place.root === place.field) ||
      whole ||
      tags.holding.some((each) => each === kind) ||
      role !== null;
    const first = words[0];
    if (!holds && first !== undefined) return [first];
    const spoken = words.length === 0 ? [] : [words.join(" "), " "];
    const assigned = kind === "slot" ? listOf(call("HTMLSlotElement", "assignedNodes", node)) : [];
    if (assigned.length > 0) return [...text, ...spoken, ...assigned];
    const shadow = call("Element", "shadowRoot", node);
    const light = listOf(call("Node", "childNodes", node)).filter(
      (child) => !shadow || !slotOf(child),
    );
    const inside = shadow ? listOf(call("Node", "childNodes", shadow)) : [];
    return [...text, ...spoken, ...light, ...inside, ...idRefs(node, "aria-owns")];
  };
}

/**
 * What each node gives the words it names, as Playwright reads a name: a text's words, and for an
 * element its attributes, kept, the elements whose words name it, the labels of a field inside,
 * its CSS words around what stands for it, and a space around a block.
 */
function stepOnPage(
  _: unknown,
  { kit, css, inner, tags }: { kit: Kit; css: Css; inner: Inner; tags: Tags },
): Step {
  const { call, listOf, keep, charge, labelledBy } = kit;
  const html = (of: unknown): string =>
    call("Element", "namespaceURI", of) === "http://www.w3.org/1999/xhtml"
      ? String(call("Element", "localName", of))
      : "";
  const labelled = new Map<string, string>(tags.labelled);
  const ignored = new Set<string>(tags.ignored);
  return (node, place) => {
    charge(1);
    const type = call("Node", "nodeType", node);
    const text = type === 3 ? call("Node", "nodeValue", node) : undefined;
    if (typeof text === "string") charge(text.length);
    if (type === 3) return [typeof text === "string" ? text : ""];
    const name = String(call("Node", "nodeName", node)).toUpperCase();
    // The field inside its own label adds nothing to its name, as Playwright has read it already.
    const ownLabel = place.label && node === place.field && node !== place.root;
    if (type !== 1 || ignored.has(name) || ownLabel) return [];
    const kind = html(node);
    const role = call("Element", "getAttribute", node, "role");
    if (typeof role === "string") charge(role.length);
    const roles = typeof role === "string" ? role.toLowerCase().split(/\s+/) : [];
    const input = kind === "input" ? String(call("HTMLInputElement", "type", node)) : "";
    const range =
      roles.some((token) => tags.ranges.some((each) => each === token)) ||
      ["meter", "progress"].includes(kind) ||
      ["range", "number"].includes(input);
    const names = node !== place.field && range ? [...tags.said, ...tags.valued] : tags.said;
    for (const each of names) keep(call("Element", "getAttribute", node, each));
    for (const target of labelledBy(node)) place.roots.push([target, false]);
    const labels = labelled.get(kind);
    const inside =
      labels === undefined || node === place.field ? [] : listOf(call(labels, "labels", node));
    for (const label of inside) place.roots.push([label, false]);
    const [own, before, after] = [css(node, null), css(node, "::before"), css(node, "::after")];
    const [first, last] = [before, after].map(({ words, block }) =>
      block && words !== "" ? ` ${words} ` : words,
    );
    // Playwright names each option apart, so options side by side make no word together.
    const option = kind === "option" || roles.includes("option");
    const gap = own.block || name === "BR" || option ? " " : "";
    const stands = inner(node, kind, place);
    for (const words of stands) if (typeof words === "string") charge(words.length);
    return [gap, first, own.words, ...stands, last, gap];
  };
}

/**
 * The words of each root as one, each node read once, with the words kept on the way, or nothing
 * when the page kept them from the walk.
 */
function contentOnPage(
  field: unknown,
  { kit, step, roots }: { kit: Kit; step: Step; roots: Root[] },
): string[] | undefined {
  const seen = new Set<unknown>();
  // The items a node gives go on the stack so that the first of them is read next.
  const enter = (node: unknown, place: Place, stack: unknown[]): void => {
    if (node === null || node === undefined || seen.has(node)) return;
    seen.add(node);
    const next = step(node, place);
    for (let at = next.length - 1; at >= 0; at -= 1) stack.push(next[at]);
  };
  for (const [root, label] of roots) {
    if (kit.state.unread) break;
    const place = { root, label, field, roots };
    const parts: string[] = [];
    const stack: unknown[] = [root];
    while (stack.length > 0 && !kit.state.unread) {
      const item = stack.pop();
      if (typeof item === "string") parts.push(item);
      else enter(item, place, stack);
    }
    kit.state.texts.push(parts.join(""));
  }
  return kit.state.unread ? undefined : kit.state.texts.filter((words) => words !== "");
}

/**
 * The words the page wrote for `element` and the groups around it, which the read shows as
 * `role`, or `unread` when the page kept them from the guard. With `alone`, those of `element` and
 * none around it, and of a label inside it both the label and the text it stands for.
 */
export async function writtenOf(
  element: ElementHandle,
  role: string,
  alone = false,
): Promise<readonly string[] | "unread"> {
  const asked: Asked = {
    ownText: FROM_CONTENT.has(role),
    list: ["listbox", "combobox"].includes(role),
    alone,
    tags: TAGS,
  };
  const kit = await element.evaluateHandle(kitOnPage);
  const held: { dispose(): Promise<void> }[] = [kit];
  try {
    const owners = await element.evaluateHandle(ownersOnPage, kit);
    held.push(owners);
    const roots = await element.evaluateHandle(namingOnPage, { kit, owners, asked });
    held.push(roots);
    const css = await element.evaluateHandle(cssOnPage, kit);
    held.push(css);
    const inner = await element.evaluateHandle(innerOnPage, { kit, asked });
    held.push(inner);
    const step = await element.evaluateHandle(stepOnPage, { kit, css, inner, tags: TAGS });
    held.push(step);
    const texts: unknown = await element.evaluate(contentOnPage, { kit, step, roots });
    return texts === undefined ? "unread" : readTexts(texts);
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}
