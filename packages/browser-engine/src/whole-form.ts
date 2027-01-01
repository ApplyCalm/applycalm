// Whether a form has every answer it requires, read before the agent types one in it or leaves one
// it typed: a page may then send the whole form by itself (ARCHITECTURE §4.4, layer 3). A change
// here is the owner's to read line by line (rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { type FormAnswers, LEAST_CHARS, WORDED } from "./pressed-form.ts";
import { type Kit, kitOnPage } from "./written.ts";

const Read = Schema.Struct({
  whole: Schema.Boolean,
  open: Schema.Boolean,
  marked: Schema.Boolean,
  /** What the field answers now. */
  own: Schema.String,
  /** Whether that is long enough to tell the form by, and no words that only look up a list. */
  tells: Schema.Boolean,
  names: Schema.Array(Schema.String),
  /** What the other fields answer. */
  values: Schema.Array(Schema.String),
  unread: Schema.Boolean,
});
const readForm = Schema.decodeUnknownSync(Read);
const Beside = Schema.Struct({ answered: Schema.Boolean, unpicked: Schema.Array(Schema.String) });
const readBeside = Schema.decodeUnknownSync(Beside);

/** What a form asks and answers, as its page shows it. */
export interface FormRead {
  /**
   * Whether each field it marks as required has its answer. Where it marks none, each of the several
   * fields the person is asked has to.
   */
  readonly whole: boolean;
  /** Whether it marks some fields as required and one of them still misses its answer. */
  readonly open: boolean;
  readonly names: readonly string[];
  /** What the other fields answer that tells the form from another. */
  readonly others: readonly string[];
  /** What the field answers, when that tells the form from another. */
  readonly own: readonly string[];
  /** All the field answers now. */
  readonly text: string;
  /** Whether another field has any answer, a choice, a file or a short one too. */
  readonly answered: boolean;
  /** Whether it marks any field as required. */
  readonly marked: boolean;
  /** The first options of its lists that the browser shows by itself, which a page may still send. */
  readonly unpicked: readonly string[];
}

/** All that `read` holds. */
export const holdsOf = ({ names, others, own }: FormRead): FormAnswers => ({
  names,
  values: [...others, ...own],
});

/**
 * What tells `read` from the one answer its page just heard. A page may ask its site about that
 * answer, such as whether a street exists, so it tells of the form only when no other does. In a form
 * that marks nothing it does so unless it is all that a request has.
 */
export const tellsOf = ({ names, others, own, marked }: FormRead): FormAnswers =>
  marked
    ? { names, values: others.length > 0 ? others : own }
    : { names, values: others, typed: own };

/** The kind of node whose prototype tells of each tag that takes an answer. */
const KINDS = {
  input: "HTMLInputElement",
  select: "HTMLSelectElement",
  textarea: "HTMLTextAreaElement",
};

interface Fields {
  readonly fields: unknown[];
  /** Whether a choice drawn of parts among them says that it is on. */
  readonly chosen: boolean;
  /** Whether the person sees a field, or the label of one drawn by its label alone. */
  readonly shows: (one: unknown) => boolean;
}

/**
 * The fields of the form around `node`, with the text boxes drawn of parts in it. A form reaches
 * into the web components in it. A field in no form is one with the others of its page in none.
 */
function fieldsOnPage(node: unknown, { kit, kinds }: { kit: Kit; kinds: object }): Fields {
  const { call, listOf } = kit;
  const kindOf = (one: unknown): unknown =>
    Reflect.get(kinds, String(call("Element", "localName", one)));
  const said = (one: unknown, name: string) => call("Element", "getAttribute", one, name) ?? null;
  const drawn = (one: unknown) => {
    const edits = said(one, "contenteditable");
    return said(one, "role") === "textbox" || (edits !== null && edits !== "false");
  };
  const around = (at: unknown, steps = 0): unknown => {
    if (at === null || at === undefined || steps > 64) return null;
    const root = call("Node", "getRootNode", at);
    const next = () =>
      root === call("Node", "getRootNode", at, { composed: true })
        ? null
        : around(call("ShadowRoot", "host", root), steps + 1);
    return call("Element", "closest", at, "form") ?? next();
  };
  const formOf = (one: unknown): unknown => {
    const kind = kindOf(one);
    return (typeof kind === "string" ? call(kind, "form", one) : null) ?? around(one);
  };
  const all = (root: unknown, kind: string): unknown[] => {
    const found = listOf(call(kind, "querySelectorAll", root, "*"));
    const shadows = found.flatMap((each) => call("Element", "shadowRoot", each) ?? []);
    return [...found, ...shadows.flatMap((each) => all(each, "DocumentFragment"))];
  };
  const form = formOf(node);
  const near =
    form === null
      ? all(call("Node", "ownerDocument", node), "Document")
      : [...listOf(call("HTMLFormElement", "elements", form)), ...all(form, "Element")];
  const fields = near.filter(
    (one) => (typeof kindOf(one) === "string" || drawn(one)) && formOf(one) === form,
  );
  const isOn = (one: unknown) =>
    ["aria-checked", "aria-pressed", "aria-selected"].some((name) => {
      const on = said(one, name);
      // A tab of the page says so of what it shows.
      const tab = name === "aria-selected" && said(one, "role") === "tab";
      return !tab && typeof on === "string" && !["false", "undefined", ""].includes(on);
    });
  const chosen = near.some((one) => one !== node && isOn(one) && formOf(one) === form);
  const isSeen = (one: unknown) =>
    call("Element", "checkVisibility", one, { checkOpacity: true, checkVisibilityCSS: true }) ===
    true;
  const shows = (one: unknown) => {
    const kind = kindOf(one);
    const labels = typeof kind === "string" ? listOf(call(kind, "labels", one)) : [];
    return isSeen(one) || labels.some(isSeen);
  };
  return { fields: [...new Set([node, ...fields])], chosen, shows };
}

interface Within {
  readonly kit: Kit;
  readonly kinds: object;
  readonly form: Fields;
}

/** What the fields of `form` beside `node` answer, in choices, files and short words too. */
function besideOnPage(node: unknown, { kit, kinds, form }: Within): unknown {
  const { call, listOf } = kit;
  const unpicked: string[] = [];
  const chooses = (one: unknown): boolean => {
    const kind = "HTMLSelectElement";
    const all = listOf(call(kind, "selectedOptions", one));
    const words = (name: string) =>
      all
        .map((each) => String(call("HTMLOptionElement", name, each)))
        .filter((each) => each.trim() !== "");
    const byItself =
      call(kind, "type", one) === "select-one" &&
      call(kind, "selectedIndex", one) === 0 &&
      Number(call(kind, "size", one)) <= 1 &&
      all.every((each) => call("Element", "hasAttribute", each, "selected") === false);
    if (byItself) unpicked.push(...words("value"), ...words("text"));
    return !byItself && words("value").length > 0;
  };
  const answers = (one: unknown): boolean => {
    const kind: unknown = Reflect.get(kinds, String(call("Element", "localName", one)));
    if (kind === "HTMLSelectElement") return chooses(one);
    const type = kind === "HTMLInputElement" ? String(call(kind, "type", one)) : "";
    if (["checkbox", "radio"].includes(type))
      return call("HTMLInputElement", "checked", one) === true;
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) return false;
    // A form goes without what a field that is off holds.
    if (call("Element", "matches", one, ":disabled") === true) return false;
    const words =
      typeof kind === "string" ? call(kind, "value", one) : call("Node", "textContent", one);
    return String(words).trim() !== "";
  };
  const others = form.fields.filter((one) => one !== node);
  return { answered: others.filter(answers).length > 0 || form.chosen, unpicked };
}

interface Needed {
  readonly fields: readonly unknown[];
  /** Whether the form marks them as required, or marks none and is known by all it asks. */
  readonly marked: boolean;
}

/** The fields `form`, that of a node, needs an answer in to be whole, as `FormRead` says. */
function neededOnPage(_node: unknown, { kit, kinds, form }: Within): Needed {
  const { call } = kit;
  const kindOf = (one: unknown): string | undefined => {
    const kind: unknown = Reflect.get(kinds, String(call("Element", "localName", one)));
    return typeof kind === "string" ? kind : undefined;
  };
  const said = (one: unknown, name: string) => call("Element", "getAttribute", one, name);
  const marked = form.fields.filter((one) => {
    const kind = kindOf(one);
    const needs = kind !== undefined && call(kind, "required", one) === true;
    return needs || said(one, "aria-required") === "true";
  });
  if (marked.length > 0) return { fields: marked, marked: true };
  const isOff = (one: unknown) =>
    ["aria-disabled", "aria-readonly"].some((name) => said(one, name) === "true");
  const asks = form.fields.filter((one) => {
    const kind = kindOf(one);
    // A page looks up what these hold, so neither is a question of the form.
    if (["combobox", "searchbox"].includes(String(said(one, "role")))) return false;
    if (isOff(one)) return false;
    if (kind === undefined) return form.shows(one);
    const type = kind === "HTMLInputElement" ? String(call(kind, "type", one)) : "";
    if (["submit", "image", "search"].includes(type)) return false;
    return call(kind, "willValidate", one) === true && form.shows(one);
  });
  // One field alone may be all a page looks up, as a street, so it tells of no form.
  return { fields: asks.length > 1 ? asks : [], marked: false };
}

interface Asked extends Within {
  readonly needed: Needed;
  /** What the agent is about to type in the field, or null when it stands as it is. */
  readonly typed: string | null;
  readonly worded: readonly string[];
  readonly least: number;
}

/**
 * What the fields of `form`, that of `node`, ask and answer, and whether the form is whole, as
 * `FormRead` says, once `node` answers what is typed.
 */
function wholeOnPage(
  node: unknown,
  { kit, kinds, form, needed, typed, worded, least }: Asked,
): unknown {
  const { call, state } = kit;
  const kindOf = (one: unknown): string | undefined => {
    const kind: unknown = Reflect.get(kinds, String(call("Element", "localName", one)));
    return typeof kind === "string" ? kind : undefined;
  };
  const said = (one: unknown, name: string) => call("Element", "getAttribute", one, name);
  const answerOf = (one: unknown): string => {
    const kind = kindOf(one);
    return String(kind === undefined ? call("Node", "textContent", one) : call(kind, "value", one));
  };
  const typeOf = (one: unknown) =>
    kindOf(one) === "HTMLInputElement" ? String(call("HTMLInputElement", "type", one)) : "";
  const own = typed ?? answerOf(node);
  const isOff = (one: unknown) =>
    ["aria-disabled", "aria-readonly"].some((name) => said(one, name) === "true");
  const groupOf = (one: unknown) =>
    call("Element", "closest", one, "fieldset, [role=group], [role=radiogroup]") ?? null;
  // A page may ask for one tick among several, and mark each box of them.
  const together = (one: unknown, each: unknown) =>
    said(each, "name") === said(one, "name") ||
    (groupOf(one) !== null && groupOf(each) === groupOf(one));
  const misses = (one: unknown): boolean => {
    const kind = kindOf(one);
    if (one === node) return own.trim() === "";
    // A list drawn over a text box keeps its answer elsewhere, so its empty box tells nothing.
    if (said(one, "role") === "combobox") return false;
    if (kind === undefined) return form.shows(one) && !isOff(one) && answerOf(one).trim() === "";
    // The browser asks nothing of a field that is off or only read, so a form can go without it.
    // A question the page hides is asked of no one.
    if (call(kind, "willValidate", one) !== true || !form.shows(one)) return false;
    // What the browser asks for covers a file, a tick and a choice among several.
    if (call(kind, "required", one) === true)
      return call("ValidityState", "valueMissing", call(kind, "validity", one)) === true;
    const type = typeOf(one);
    if (type !== "checkbox" && type !== "radio") return answerOf(one).trim() === "";
    const ticked = (each: unknown) =>
      typeOf(each) === type && call("HTMLInputElement", "checked", each) === true;
    return !form.fields.some((each) => ticked(each) && together(one, each));
  };
  const named = form.fields.filter((one) => !["hidden", "file"].includes(typeOf(one)));
  const texts = form.fields.filter((one) => {
    const type = typeOf(one);
    // A form goes without what a field that is off holds.
    if (one === node || call("Element", "matches", one, ":disabled") === true) return false;
    return type === "" ? kindOf(one) !== "HTMLSelectElement" : worded.includes(type);
  });
  const here = call("Node", "isConnected", node) === true;
  return {
    whole: here && needed.fields.length > 0 && !needed.fields.some(misses),
    marked: needed.marked,
    open: here && needed.marked && needed.fields.some(misses),
    own,
    tells: own.trim().length >= least && said(node, "role") !== "combobox",
    names: named.map((one) => said(one, "name") ?? "").filter((one) => one !== ""),
    values: texts.map(answerOf).filter((one) => one.trim().length >= least),
    unread: state.unread,
  };
}

/** Runs `reads` on `handle`, which the page keeps no longer than that, however it ends. */
async function withHandle<H extends { readonly dispose: () => Promise<void> }, A>(
  handle: H,
  reads: (handle: H) => Promise<A>,
): Promise<A> {
  try {
    return await reads(handle);
  } finally {
    await handle.dispose();
  }
}

/**
 * What the form of `field` asks and answers once the agent types `typed` in it, or as it stands when
 * nothing is typed. Null when the page keeps the form from being read, as it may hide a whole one.
 */
export const formRead = async (
  field: ElementHandle,
  typed: string | null,
): Promise<FormRead | null> =>
  withHandle(await field.evaluateHandle(kitOnPage), async (kit) =>
    withHandle(await field.evaluateHandle(fieldsOnPage, { kit, kinds: KINDS }), async (form) =>
      withHandle(
        await field.evaluateHandle(neededOnPage, { kit, kinds: KINDS, form }),
        async (needed) => {
          const within = { kit, kinds: KINDS, form, needed };
          const beside = readBeside(await field.evaluate(besideOnPage, within));
          const asked = { ...within, typed, worded: WORDED, least: LEAST_CHARS };
          const read = readForm(await field.evaluate(wholeOnPage, asked));
          const { whole, open, marked, own, tells, names, values, unread } = read;
          if (unread) return null;
          return {
            whole,
            open,
            marked,
            names: [...new Set(names)],
            others: values.filter((one) => one.trim() !== own.trim()),
            own: tells ? [own] : [],
            text: own.trim(),
            ...beside,
          };
        },
      ),
    ),
  );
