// What the fields of a frame show of what they hold, asked in one look at all of them, so a field
// the person points at is never named by its answer (ARCHITECTURE §4.2). Nothing here presses,
// focuses or changes anything of the page.
import { Schema } from "effect";
import type { Layout } from "./point-page.ts";
import type { Kit } from "./written.ts";

/** What one field shows of what it holds. */
const Look = Schema.Struct({
  /** Whether it is a button that shows an answer, so its own words may be that answer. */
  answers: Schema.Boolean,
  /** Whether the page names it by more than the words on it. */
  named: Schema.Boolean,
  /** Whether that is another element the person sees, as a label is, and no words of the page alone. */
  labelled: Schema.Boolean,
  /** The words it, its label or the box drawn around it, shows of what a field holds. */
  holds: Schema.Array(Schema.String),
  /** For a button, the words of the list item it stands in, as what it takes away. */
  item: Schema.Array(Schema.String),
  /** The words on it. */
  shown: Schema.String,
});
export type Look = typeof Look.Type;

const Looks = Schema.Struct({
  looks: Schema.Array(Look),
  /** The place of the first radio that answers each radio's question, and -1 for another field. */
  firsts: Schema.Array(Schema.Int),
  /** What the person or the agent typed into the frame, and the names of its files. */
  typed: Schema.Array(Schema.String),
  /** The words of each chip that a button beside them takes away. */
  chips: Schema.Array(Schema.String),
  /** Whether the frame kept some of it from being read, so none of its words can be told apart. */
  unread: Schema.Boolean,
});
export type Looks = typeof Looks.Type;
// What the page's own code answers is parsed.
export const readLooks = Schema.decodeUnknownSync(Looks);

interface Tools {
  readonly kit: Kit;
  readonly layout: Layout;
}

/** How a look reads the words of elements. */
interface Words {
  /** `words` with its spaces run together, or "" for anything but words. */
  readonly said: (words: unknown) => string;
  readonly attribute: (element: unknown, name: string) => string;
  readonly textOf: (element: unknown) => string;
  /** Each text under `element`, with the element it stands in. */
  readonly textsIn: (element: unknown) => { readonly words: string; readonly around: unknown }[];
  readonly holds: (element: unknown, inner: unknown) => boolean;
  /** The other elements that name `field`: its labels, and those its attribute lists. */
  readonly labelsOf: (field: unknown) => unknown[];
  readonly all: (selector: string, under?: unknown) => unknown[];
}

/** Makes the look's tools. It runs in the page, as each step below does. */
export function wordsOnPage({ call, listOf, labelledBy }: Kit): Words {
  const textsIn = (element: unknown) => {
    const page = call("Node", "ownerDocument", element);
    const walker = call("Document", "createTreeWalker", page, element, 4);
    const texts: { words: string; around: unknown }[] = [];
    let node = call("TreeWalker", "nextNode", walker) ?? null;
    while (node !== null && texts.length < 500) {
      const words = tools.said(call("Node", "textContent", node));
      if (words !== "") texts.push({ words, around: call("Node", "parentElement", node) });
      node = call("TreeWalker", "nextNode", walker) ?? null;
    }
    return texts;
  };
  const labelled = [
    ["input", "HTMLInputElement"],
    ["select", "HTMLSelectElement"],
    ["textarea", "HTMLTextAreaElement"],
    ["button", "HTMLButtonElement"],
  ] as const;
  const labelsOf = (field: unknown) => {
    const own = labelled.flatMap(([tag, kind]) =>
      call("Element", "matches", field, tag) === true ? listOf(call(kind, "labels", field)) : [],
    );
    return [...labelledBy(field), ...own].filter(
      (label) => typeof label === "object" && label !== null && label !== field,
    );
  };
  const tools: Words = {
    labelsOf,
    said: (words) => (typeof words === "string" ? words.replaceAll(/\s+/g, " ").trim() : ""),
    attribute: (element, name) => tools.said(call("Element", "getAttribute", element, name)),
    textOf: (element) => tools.said(call("Node", "textContent", element)),
    textsIn,
    holds: (element, inner) => call("Node", "contains", element, inner) === true,
    all: (selector, under) =>
      listOf(
        under === undefined
          ? call("Document", "querySelectorAll", Reflect.get(globalThis, "document"), selector)
          : call("Element", "querySelectorAll", under, selector),
      ),
  };
  return tools;
}

type ValuesOf = (field: unknown, role: string) => string[];

/** Makes what tells the words of what a field holds: typed, chosen, drawn or named as a file. */
export function valuesOnPage(words: Words, { kit, layout: { is } }: Tools): ValuesOf {
  const { call, listOf } = kit;
  const { said, attribute, textOf, textsIn, labelsOf, all } = words;
  // A list with nothing chosen can show its own name, as its first option.
  const isChosen = (option: unknown, field: unknown) => {
    if (call("HTMLOptionElement", "value", option) === "") return false;
    if (call("HTMLOptionElement", "disabled", option) === true) return false;
    const names = [attribute(field, "aria-label"), ...labelsOf(field).map(textOf)];
    return call("HTMLOptionElement", "index", option) !== 0 || !names.includes(textOf(option));
  };
  const unchosen = ["checkbox", "radio", "button", "submit", "reset", "image"];
  return (field, role) => {
    if (is(field, "input")) {
      const type = said(call("HTMLInputElement", "type", field));
      if (type === "file")
        return listOf(call("HTMLInputElement", "files", field)).map((file) =>
          said(call("File", "name", file)),
        );
      return unchosen.includes(type) ? [] : [said(call("HTMLInputElement", "value", field))];
    }
    if (is(field, "textarea")) return [said(call("HTMLTextAreaElement", "value", field))];
    if (is(field, "select"))
      return listOf(call("HTMLSelectElement", "selectedOptions", field))
        .filter((option) => isChosen(option, field))
        .map(textOf);
    if (role === "listbox") return all('[aria-selected="true"]', field).map(textOf);
    if (["slider", "spinbutton"].includes(role))
      return ["aria-valuetext", "aria-valuenow"].map((name) => attribute(field, name));
    return ["combobox", "textbox", "searchbox"].includes(role)
      ? [textOf(field), ...textsIn(field).map((text) => text.words)]
      : [];
  };
}

interface AskedLooks extends Tools {
  readonly words: Words;
  readonly valuesOf: ValuesOf;
  readonly roles: readonly string[];
}

interface Boxed {
  readonly box: unknown;
  readonly holds: readonly string[];
}

/** The box the page draws around each field it draws none on, with the words in it. */
export function boxesOnPage(
  fields: unknown[],
  { kit, layout, words, roles, most }: AskedLooks & { readonly most: number },
): (Boxed | null)[] {
  const { rectOf, outOf, is } = layout;
  const asks = ["combobox", "listbox", "searchbox", "slider", "spinbutton", "textbox"];
  const asking = fields.filter((_, place) => asks.includes(roles[place] ?? ""));
  const drawn = (element: unknown, itself: boolean) => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    if (typeof computed !== "function") return true;
    const style: unknown = Reflect.apply(computed, globalThis, [element]);
    const said = (name: string) =>
      String(kit.call("CSSStyleDeclaration", "getPropertyValue", style, name));
    if (Number.parseFloat(said("border-bottom-width")) > 0) return true;
    if (said("box-shadow") !== "none") return true;
    // A colour ends with how solid it is when it is not wholly so.
    return !itself && !/^transparent$|[,/] 0\)$/.test(said("background-color"));
  };
  const boxOf = (field: unknown): unknown => {
    let around = field;
    for (let steps = 0; steps < 7 && around !== null; steps += 1) {
      const wide = is(around, "html, body, main, form, fieldset") || rectOf(around).height > most;
      const shared = asking.some((other) => other !== field && words.holds(around, other));
      if (wide || shared) return null;
      if (drawn(around, around === field)) return around === field ? null : around;
      around = outOf(around);
    }
    return null;
  };
  return fields.map((field, place) => {
    const box = asking.includes(field) ? boxOf(field) : null;
    if (box === null) return null;
    const { y, height } = rectOf(field);
    const labels = [...kit.labelledBy(field), ...words.all("label, legend", box)];
    const named = labels.filter((label) => typeof label === "object" && label !== null);
    // A list draws its answers over its field or above it, and a plain field beside it.
    const lists = roles[place] === "combobox" || roles[place] === "listbox";
    // A drawn answer, unlike a question over the field, has a look or a button of its own.
    const answer = (from: unknown) => {
      for (let one = from; one !== null && !words.holds(one, field); one = outOf(one))
        if (drawn(one, false) || words.all("button, [role=button]", one).length > 0) return true;
      return false;
    };
    const holds = words.textsIn(box).filter(({ around }) => {
      const at = rectOf(around);
      const beside = at.y < y + height && at.y + at.height > y;
      const says = beside || (lists && (at.y >= y + height || answer(around)));
      return says && !named.some((label) => words.holds(label, around));
    });
    return { box, holds: holds.map((text) => text.words) };
  });
}

/** Whether each button is one that shows an answer: it opens a list, or has a label or a value. */
export function answersOnPage(
  fields: unknown[],
  { kit, layout: { is }, words, roles }: AskedLooks,
): boolean[] {
  const { call, idRefs, listOf } = kit;
  return fields.map((field, place) => {
    if (roles[place] !== "button") return false;
    const popup = words.attribute(field, "aria-haspopup");
    if ((popup !== "" && popup !== "false") || is(field, "[aria-expanded]")) return true;
    const lists = ["aria-controls", "aria-owns"].flatMap((name) => idRefs(field, name));
    if (
      lists.some((list) => typeof list === "object" && list !== null && is(list, "[role=listbox]"))
    )
      return true;
    if (!is(field, "button")) return false;
    if (listOf(call("HTMLButtonElement", "labels", field)).length > 0) return true;
    const beside = ["previousElementSibling", "nextElementSibling"].map((name) =>
      call("Element", name, field),
    );
    const kept = beside.some((one) => one !== null && is(one, 'select, input[type="hidden"]'));
    return kept && call("HTMLButtonElement", "type", field) !== "submit";
  });
}

/** The place of the first radio that answers each radio's question, and -1 for any other field. */
export function radiosOnPage(
  fields: unknown[],
  { kit: { call }, layout: { is, outOf }, words: { attribute }, roles }: AskedLooks,
): number[] {
  // Radios of one name in one form answer one question, and so do unnamed ones of one group.
  const sets: { readonly around: unknown; readonly name: string; readonly first: number }[] = [];
  const groupOf = (radio: unknown) => {
    let around = outOf(radio);
    while (around !== null && !is(around, "[role=radiogroup], [role=group], fieldset"))
      around = outOf(around);
    return around;
  };
  const firstOf = (radio: unknown, place: number): number => {
    const name = is(radio, "input") ? attribute(radio, "name") : "";
    const around = name === "" ? groupOf(radio) : call("HTMLInputElement", "form", radio);
    if (name === "" && around === null) return place;
    const set = sets.find((one) => one.around === around && one.name === name);
    if (set === undefined) sets.push({ around, name, first: place });
    return set?.first ?? place;
  };
  return fields.map((field, place) => (roles[place] === "radio" ? firstOf(field, place) : -1));
}

/** The words of the list item each button stands in, unless the item has a field. */
export function itemsOnPage(
  fields: unknown[],
  { layout: { is, outOf }, words, roles }: AskedLooks,
): string[][] {
  const itemOf = (button: unknown): string[] => {
    let item = button;
    for (let steps = 0; steps < 5 && item !== null; steps += 1) {
      if (is(item, "li, [role=listitem], [role=option], [role=row]"))
        return words.all("input, select, textarea, label", item).length > 0
          ? []
          : words
              .textsIn(item)
              .flatMap((one) => (words.holds(button, one.around) ? [] : [one.words]));
      item = outOf(item);
    }
    return [];
  };
  return fields.map((field, place) =>
    ["button", "link"].includes(roles[place] ?? "") ? itemOf(field) : [],
  );
}

/** The words of each chip of the frame, as a field draws each answer with a button to remove it. */
export function chipsOnPage(words: Words, { layout: { rectOf, is, outOf } }: Tools): string[] {
  const { attribute, textOf, textsIn, all, holds } = words;
  const chipOf = (button: unknown): string[] => {
    const label = `${attribute(button, "aria-label")} ${attribute(button, "title")}`;
    const crossed = /^[x×✕✖✗⨯]$/iu.test(textOf(button)) && !/clear|مسح/iu.test(label);
    const removes = crossed || /remove|delete|حذف|[إا]زال/iu.test(label);
    let item = outOf(button);
    for (let steps = 0; steps < 3 && item !== null; steps += 1) {
      const fields = "input, select, textarea, [role=combobox], [role=textbox]";
      if (rectOf(item).height > 60 || is(item, fields) || all(fields, item).length > 0) return [];
      const said = textsIn(item).flatMap((one) => (holds(button, one.around) ? [] : [one.words]));
      if (said.length > 0) return removes || said.some((each) => label.includes(each)) ? said : [];
      item = outOf(item);
    }
    return [];
  };
  return all('button, [role="button"]').flatMap(chipOf);
}

/** What each of `fields`, of `roles`, shows of what it holds, and what the frame's people typed. */
export function looksOnPage(
  fields: unknown[],
  asked: AskedLooks & {
    readonly boxes: (Boxed | null)[];
    readonly answers: readonly boolean[];
    readonly firsts: number[];
    readonly items: readonly string[][];
    readonly chips: string[];
  },
): Looks {
  const { kit, layout, words, valuesOf, roles, boxes, answers, firsts, items, chips } = asked;
  const { attribute, textOf, labelsOf, holds, all } = words;
  const editable = '[contenteditable]:not([contenteditable="false"])';
  // A hidden input holds the page's own words, as what a button of the form does.
  const typing = `input:not([type="hidden"]), textarea, ${editable}`;
  const looks = fields.map((field, place) => {
    const role = roles[place] ?? "";
    const press = role === "button" || role === "link";
    const boxed = boxes.find((one) => press && one !== null && holds(one.box, field));
    const submits =
      layout.is(field, "button") && kit.call("HTMLButtonElement", "type", field) === "submit";
    const inBox = boxed !== undefined && !submits;
    const answer = answers[place] === true || (role === "button" && inBox);
    const labels = labelsOf(field);
    const own = attribute(field, "aria-label") !== "";
    // A name takes in the values of the other fields its label holds.
    const inLabels = labels
      .flatMap((label) => all(`${typing}, select`, label))
      .filter((one) => one !== field)
      .flatMap((one) => valuesOf(one, "textbox"));
    return {
      answers: answer,
      named: own || labels.length > 0,
      labelled: labels.length > 0 && (!own || attribute(field, "aria-labelledby") !== ""),
      holds: [
        ...valuesOf(field, role),
        ...inLabels,
        ...(boxes[place]?.holds ?? []),
        ...(inBox ? (boxed?.holds ?? []) : []),
      ],
      item: answer ? [] : (items[place] ?? []),
      shown: press ? textOf(field) : "",
    };
  });
  const typed = all(typing).flatMap((one) => valuesOf(one, "textbox"));
  return { looks, firsts, typed, chips, unread: kit.state.unread };
}
