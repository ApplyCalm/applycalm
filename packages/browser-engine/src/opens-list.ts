// Whether a button's own marks say that it opens a list box, as a field that shows its answer on a
// button does, or a closed part of its page, and what the read shows beside a button of a list, as
// it shows beside a field. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle, JSHandle, Page } from "playwright-core";
import { type Seen, withLists } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";
import { BATCH, withElement } from "./links.ts";
import { type Kit, kitOnPage, writtenOf } from "./written.ts";

/** What the page says of a button. */
const Marks = Schema.Struct({
  opens: Schema.Boolean,
  /** Whether it is all that its heading holds, and whether it opens a closed part there. */
  heads: Schema.Boolean,
  closed: Schema.Boolean,
  /** Whether the page names the button by more than it shows, which may be the answer it holds. */
  named: Schema.Boolean,
  /** Whether the page kept any of this from the walk, so the button may open a list all the same. */
  unread: Schema.Boolean,
  /** What the button holds, and the words of each label of its own that stands outside it. */
  shown: Schema.String,
  labels: Schema.Array(Schema.String),
});
export type Marks = typeof Marks.Type;
const readMarks = Schema.decodeUnknownSync(Marks);
export const readEachMarks = Schema.decodeUnknownSync(Schema.Array(Marks));

/** What a button is to the heading it stands in, if it stands in one. */
interface Heads {
  /** Whether it is all that its heading holds: no other control, and no words but its own. */
  readonly heads: boolean;
  /** Whether it also says that the part under the heading is closed, and holds no control itself. */
  readonly closed: boolean;
}

/** What finds an element of any of `roles`, each a token of what the page writes. */
const ofRoles = (roles: string): string =>
  roles
    .split(" ")
    .map((role) => `[role~="${role}" i]`)
    .join(", ");

const PARTS = {
  heading: ':is(h1, h2, h3, h4, h5, h6):not([role]), [role="heading" i]',
  // What a person can press or fill, and a slot, which shows what stands elsewhere.
  control: `a, area, button, input, select, textarea, label, summary, slot, iframe, object, embed,
    [contenteditable], [tabindex]:not([tabindex="-1"]), ${ofRoles(
      "button link checkbox radio switch tab menu menubar menuitem menuitemcheckbox menuitemradio textbox searchbox combobox listbox option slider spinbutton",
    )}`,
  // What gives words that are no text of the page.
  labelled: '[aria-label], [aria-labelledby], [title], [alt]:not([alt=""])',
  // What opens over a page, and is no part of it.
  box: `dialog, [popover], [aria-modal="true" i], ${ofRoles(
    "alertdialog dialog grid listbox menu menubar tooltip tree treegrid",
  )}`,
};

/**
 * Gives, on the page, what tells whether a button is the heading of a closed part. The heading is the
 * proof: no button that sends, answers or deletes is all that its heading holds.
 */
function headsOnPage(
  { call, idRefs, listOf }: Kit,
  { heading, control, labelled, box }: typeof PARTS,
): (node: unknown) => Heads {
  const is = (element: unknown, selector: string) =>
    call("Element", "matches", element, selector) === true;
  const wordsOf = (element: unknown) =>
    String(call("Node", "textContent", element)).replaceAll(/\s/g, "");
  const shadowOf = (element: unknown) => call("Element", "shadowRoot", element) ?? null;
  const allIn = (root: unknown, kind: "Element" | "DocumentFragment" = "Element"): unknown[] =>
    listOf(call(kind, "querySelectorAll", root, "*")).flatMap((each) => [each, ...shadowIn(each)]);
  const shadowIn = (element: unknown): unknown[] => {
    const shadow = shadowOf(element);
    return shadow === null ? [] : allIn(shadow, "DocumentFragment");
  };
  const isAll = (node: unknown): boolean => {
    const head = call("Element", "closest", node, heading) ?? null;
    if (head === null || wordsOf(head) !== wordsOf(node)) return false;
    return [head, ...listOf(call("Element", "querySelectorAll", head, "*"))]
      .filter((each) => call("Node", "contains", node, each) !== true)
      .every((each) => !is(each, control) && !is(each, labelled) && shadowOf(each) === null);
  };
  // A button that is on or off is a switch, whatever it opens as well.
  const saysClosed = (node: unknown): boolean =>
    is(node, '[aria-expanded="false" i]:not([popovertarget], [commandfor], [aria-pressed])') &&
    !is(node, '[aria-haspopup]:not([aria-haspopup="false" i])') &&
    !["aria-controls", "aria-owns"]
      .flatMap((name) => idRefs(node, name))
      .some((one) => one !== null && one !== undefined && is(one, box));
  return (node) => {
    const heads = isAll(node);
    const holdsNone = () => ![...shadowIn(node), ...allIn(node)].some((each) => is(each, control));
    return { heads, closed: heads && saysClosed(node) && holdsNone() };
  };
}

/** Gives, on the page, what tells the marks of a button. */
function marksOnPage(
  { call, idRefs, labelledBy, listOf, state }: Kit,
  headsIn: (node: unknown) => Heads,
): (node: unknown) => Marks {
  const said = (element: unknown, name: string): string[] => {
    const words = call("Element", "getAttribute", element, name);
    return typeof words === "string" ? words.toLowerCase().split(/\s+/) : [];
  };
  const textOf = (element: unknown): string => {
    const text = call("Node", "textContent", element);
    return typeof text === "string" ? text.trim() : "";
  };
  const squashed = (element: unknown): string =>
    textOf(element).replaceAll(/\s/g, "").toLowerCase();
  return (node) => {
    // "true" says a menu, whose items are commands.
    const opens =
      said(node, "aria-haspopup").includes("listbox") ||
      ["aria-controls", "aria-owns"]
        .flatMap((name) => idRefs(node, name))
        .filter((named) => named !== null && named !== undefined)
        .some((named) => said(named, "role").includes("listbox"));
    const button = call("Element", "localName", node) === "button";
    const labels = [
      ...labelledBy(node),
      ...(button ? listOf(call("HTMLButtonElement", "labels", node)) : []),
    ].filter((label) => label !== null && label !== undefined);
    const words = [said(node, "aria-label").join(""), ...labels.map((at) => squashed(at))];
    return {
      opens,
      ...headsIn(node),
      named: words.some((one) => !squashed(node).includes(one)),
      unread: state.unread,
      shown: textOf(node),
      labels: labels
        .filter((at) => call("Node", "contains", node, at) !== true)
        .map((at) => textOf(at)),
    };
  };
}

type Held = { dispose(): Promise<void> }[];

/** What tells the marks of a button on the page of `kit`. What it holds there goes into `held`. */
export async function marksIn(kit: JSHandle<Kit>, held: Held) {
  const headsIn = await kit.evaluateHandle(headsOnPage, PARTS);
  held.push(headsIn);
  const marks = await kit.evaluateHandle(marksOnPage, headsIn);
  held.push(marks);
  return marks;
}

export async function marksOf(element: ElementHandle): Promise<Marks> {
  const kit = await element.evaluateHandle(kitOnPage);
  const held: Held = [kit];
  try {
    const marks = await marksIn(kit, held);
    return readMarks(await element.evaluate((node, tell) => tell(node), marks));
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}

/** Whether `marks`, all read, say that the button opens a list. */
const surelyOpens = ({ opens, unread }: Marks): boolean => opens && !unread;

/** `text` with its spaces run together, as Playwright writes a name (Playwright 1.65). */
export const asName = (text: string): string =>
  text
    .replaceAll(/[\u200b\u00ad]/g, "")
    .trim()
    .replaceAll(/\s+/g, " ");

const WORD = /[\p{L}\p{M}\p{N}]/u;
/** Whether `name` starts with `label` and then a new word, or is that label. */
const startsWith = (name: string, label: string): boolean =>
  WORD.test(label) && name.startsWith(label) && !WORD.test(name.charAt(label.length));

/** The label at the start of `name`, which holds nothing of what the button shows, or nothing. */
export function labelIn(name: string, { shown, labels }: Marks): string | undefined {
  const value = asName(shown);
  return labels
    .map(asName)
    .find((label) => startsWith(name, label) && (value === "" || !label.includes(value)));
}

/**
 * How the search for a question takes the button named `name`: by the words of its name before the
 * answer it shows, or by whether the page names it by more than that answer.
 */
export function askedBy(name: string, marks: Marks): boolean | string {
  if (!marks.named) return false;
  const value = asName(marks.shown);
  const at = value === "" ? -1 : name.indexOf(value);
  const label = labelIn(name, marks) ?? name.slice(0, Math.max(at, 0)).trim();
  return WORD.test(label) ? label : true;
}

/**
 * What the marks of a button, all read, say of it: whether it opens a list box, and where it is all
 * that its heading holds, whether it opens a closed part, and every word the page writes on it. Its
 * text counts as it stands too, as a label may hide a part of a word in it.
 */
export async function opensBy(
  element: ElementHandle,
  role: string,
): Promise<Pick<Control, "opensList" | "heads">> {
  const marks = role === "button" ? await marksOf(element) : undefined;
  if (marks === undefined || marks.unread) return {};
  const { closed, shown } = marks;
  const words = marks.heads ? await writtenOf(element, role, true) : "unread";
  return {
    ...(marks.opens ? { opensList: true } : {}),
    ...(words === "unread" ? {} : { heads: { closed, words: [...words, shown] } }),
  };
}

/**
 * The words the read shows beside `ref`, a button that opens a list, up to the field or the list
 * before it, and those over its group that name an ID, as a field has both (elements.ts), and the
 * words it is asked by, without the answer it shows. Which other buttons of the read open one is
 * asked only here, as few acts need it.
 */
export async function wordsAtButton(
  tab: Page,
  seen: ReadonlyMap<string, Seen>,
  ref: string,
): Promise<Pick<Seen, "beside" | "under"> & { readonly asks?: string }> {
  const lists = new Map<string, boolean | string>([[ref, false]]);
  const buttons = [...seen].flatMap(([each, { role }]) => (role === "button" ? [each] : []));
  for (let start = 0; start < buttons.length; start += BATCH) {
    const batch = buttons.slice(start, start + BATCH);
    const found = await Promise.all(batch.map((one) => withElement(tab, one, marksOf)));
    for (const [index, lookup] of found.entries()) {
      const one = batch[index];
      // The words before a button that is gone are read past it, so none goes unread.
      if (one !== undefined && !lookup.gone && surelyOpens(lookup.value))
        lists.set(one, askedBy(seen.get(one)?.name ?? "", lookup.value));
    }
  }
  const { beside, under, name } = withLists(seen, lists).get(ref) ?? {};
  return {
    ...(beside === undefined ? {} : { beside }),
    ...(under === undefined ? {} : { under }),
    ...(name === undefined ? {} : { asks: name }),
  };
}
