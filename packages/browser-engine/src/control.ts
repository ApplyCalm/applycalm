// What the guard reads of an element on the page, for an act and for a read that hides the person's
// values (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Seen } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";

/**
 * The parts of an element the engine reads on the page. The engine compiles without the page's
 * types, and the tests with them, so every node has the name this asks for, and what only an
 * element has is optional. A form's field named as one of these hides the form's own.
 */
interface ControlNode {
  readonly nodeName: string;
  readonly form?: unknown;
  readonly isContentEditable?: unknown;
  readonly parentElement?: ControlNode | null;
  /** A label's control, which a fill or a tick on the label goes to. */
  readonly control?: unknown;
  readonly matches?: unknown;
  readonly closest?: unknown;
}

/** A node whose own `closest` the page has not hidden. */
interface Closing extends ControlNode {
  readonly closest: (selectors: string) => ControlNode | null;
}

/** A node whose own `matches`, `closest` and `isContentEditable` the page has not hidden. */
interface Querying extends Closing {
  readonly isContentEditable?: boolean;
  readonly matches: (selectors: string) => boolean;
}

/** What the page tells of an element besides its attributes. */
interface OnPage {
  readonly tag: string;
  readonly inForm: boolean;
  readonly actsElsewhere: boolean;
  readonly listed: boolean;
}

/**
 * Whether Playwright puts a fill, a choice, a tick or an upload on `node` into another element,
 * read on the page, as its retarget and its fill's focus do. It runs in the page, so it calls
 * nothing outside.
 */
function onPage(node: ControlNode): OnPage {
  const closing = (each: ControlNode): each is Closing => typeof each.closest === "function";
  const querying = (each: ControlNode): each is Querying =>
    closing(each) &&
    typeof each.matches === "function" &&
    ["undefined", "boolean"].includes(typeof each.isContentEditable);
  // The form a control belongs to, by its form attribute or the form around it.
  const known = { tag: node.nodeName, inForm: node.form !== undefined && node.form !== null };
  // A list it stands in now, as the page may move it into one after the read.
  const listed =
    closing(node) && node.closest("[role=listbox], [role=combobox], [role=option]") !== null;
  // A node whose own methods or editing the page hides cannot be followed, so the act is taken to
  // go elsewhere.
  if (!querying(node)) return { ...known, actsElsewhere: true, listed };
  // An element that is no control itself passes the act to a button, a box or a radio around it,
  // or to a label's control.
  const own = node.matches("input, textarea, select") || node.isContentEditable === true;
  const around = own
    ? node
    : (node.closest("button, [role=button], [role=checkbox], [role=radio]") ?? node);
  if (!querying(around)) return { ...known, actsElsewhere: true, listed };
  const named =
    around.isContentEditable === true ||
    around.matches(
      "a, input, textarea, button, select, option, optgroup, [role=link], [role=button], [role=checkbox], [role=radio]",
    );
  const control = named ? undefined : around.closest("label")?.control;
  const target = control === undefined || control === null ? around : control;
  // Playwright's fill on an editable whose parent reads as editable, but for an input or a text
  // area, which it knows by its tag's name, focuses an editable around it. Both read the parent's
  // editing by its truth, so a form's field that makes a form read as editable does so for both.
  const plain = ["input", "textarea"].includes(node.nodeName.toLowerCase());
  const nested =
    !plain && node.isContentEditable === true && Boolean(node.parentElement?.isContentEditable);
  return { ...known, actsElsewhere: nested || target !== node, listed };
}

/**
 * What the guard reads of an element: the read's role, name and groups, and its tag, type,
 * autocomplete, placeholder and form, and whether Playwright acts on another element for it.
 */
export async function controlOf(element: ElementHandle, seen: Seen): Promise<Control> {
  const { tag, inForm, actsElsewhere, listed } = await element.evaluate(onPage);
  const type = await element.getAttribute("type");
  const autocomplete = await element.getAttribute("autocomplete");
  const placeholder = await element.getAttribute("placeholder");
  return {
    ...seen,
    ...(listed ? { inList: true } : {}),
    tag,
    inForm,
    actsElsewhere,
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
  };
}
