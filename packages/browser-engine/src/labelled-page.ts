// Finds the radio buttons, boxes and file fields a page hides and draws on a label, a button, a
// link or words beside them. Each function runs in the page, so it calls nothing outside. What they
// find allows nothing: the guard judges the hidden control itself (ARCHITECTURE §4.4).
import type { GroupsOf } from "./labelled-groups.ts";
import type { Look, Words } from "./labelled-look.ts";
import type { Kit } from "./written.ts";

/** What the page is asked by, each a selector. */
export const ASKED = {
  hidden: 'input:is([type="radio" i], [type="checkbox" i], [type="file" i])',
  file: 'input[type="file" i]',
  field:
    'input:not([type="hidden" i], [type="submit" i], [type="button" i], [type="image" i], [type="reset" i]), select, textarea, [contenteditable=""], [contenteditable="true" i], [role~="textbox" i], [role~="combobox" i]',
  // What a script opens a file field from. A link that leads elsewhere opens none, and a button
  // that says it sends or clears the form does that.
  opener:
    ':is(button, input[type="button" i], summary, a, [role~="button" i], [role~="link" i], [tabindex="0"]):not([type="submit" i], [type="reset" i], input:not([type="button" i]), select, textarea, a[href]:not([href=""], [href^="#"], [href^="javascript:" i]))',
  // A press on a label inside one of these presses it too.
  leads: 'a, area, button, [role~="button" i], [role~="link" i]',
  // What the words beside a box may belong to in its place.
  other:
    'button, summary, area, iframe, object, embed, [role~="button" i], input:is([type="submit" i], [type="button" i], [type="image" i], [type="reset" i])',
  // What a person moves or picks from a menu by, whatever box stands in it.
  item: '[role~="tab" i], [role~="menuitem" i]',
  // What a script makes a person press, which is a choice of its own when it shows words. A link in
  // the words is a part of them.
  pressable: '[tabindex]:not([tabindex^="-"], a[href]), [role~="tab" i], [role~="menuitem" i]',
  // What holds more than one question, whatever stands in it now.
  whole: "html, body, main, form",
  // A choice the page draws with a role of its own is in the read already.
  drawn:
    '[role~="radio" i], [role~="checkbox" i], [role~="switch" i], [role~="option" i], [role~="listbox" i], [role~="combobox" i], [role~="menuitemradio" i], [role~="menuitemcheckbox" i]',
};
type Asked = typeof ASKED;

/**
 * A control the page hides, and what it draws for it: labels, the one opener of a file field, or the
 * words of a choice with no label.
 */
export interface Pair {
  readonly input: unknown;
  readonly by: readonly unknown[];
  /** Whether only where the two stand tells that the opener is the field's, and no label does. */
  readonly guessed: boolean;
  /**
   * What holds the words and the choice, where the words take the press, as no label passes one to
   * a choice that has none.
   */
  readonly block?: unknown;
}

/** What shows the words beside a hidden choice with no label, and what holds both. */
interface Near {
  readonly words: unknown;
  readonly block: unknown;
}

export type Beside = (input: unknown) => Near | undefined;

/**
 * Finds the words beside a choice with no label: those of the nearest block that shows any and holds
 * nothing else they may belong to. A tick presses them as a person does, so it turns the choice only
 * where the page's own script does that, and never a trap for programs.
 */
export function besideOnPage({ kit, look, words, asked }: Tools): Beside {
  const { call, listOf } = kit;
  // The read leaves out a name past this, so the guard could not judge the rest of the words.
  const LONGEST = 900;
  // The text of a block with its blanks and scripts. Reading the words of more takes too long.
  const MOST = 5000;
  // As much for all of them, so that the labels of the others are still read.
  let rest = 4 * MOST;
  // A label that names a field passes a press to it.
  const names = (element: unknown): boolean =>
    look.is(element, "label") &&
    call("Element", "namespaceURI", element) === "http://www.w3.org/1999/xhtml" &&
    call("HTMLLabelElement", "control", element) !== null;
  const others = look.all.filter(
    (each) => look.is(each, `${asked.field}, ${asked.other}, ${asked.drawn}`) || names(each),
  );
  const held = new Map<unknown, number>();
  for (const each of others)
    for (const block of look.around(each)) held.set(block, (held.get(block) ?? 0) + 1);
  // A person's click goes up from the words themselves. No label is pressed (click.ts), so for one
  // with no field it goes up from what holds it.
  const deepest = (block: unknown, said: string): unknown => {
    let at = block;
    for (;;) {
      // Each step reads the words once more.
      rest -= said.length;
      if (rest < 0) return at;
      const next = listOf(call("Element", "children", at)).find((each) => words(each) === said);
      // A part that takes no room of its own shows its words in the place of what holds it.
      if (
        next === undefined ||
        look.is(next, "label") ||
        look.style(next, "display") === "contents"
      )
        return at;
      at = next;
    }
  };
  const pressable = look.all.filter((each) => look.is(each, asked.pressable));
  const holdsAnother = (block: unknown, input: unknown): boolean =>
    pressable.some(
      (each) =>
        look.around(each).includes(block) &&
        !look.around(input).includes(each) &&
        words(each) !== "",
    );
  return (input) => {
    if (look.around(input).some((each) => look.is(each, asked.item))) return undefined;
    for (const block of look.around(input).slice(1)) {
      if (held.get(block) !== 1 || look.is(block, asked.whole)) return undefined;
      if (look.is(block, "label")) continue;
      const { length } = String(call("Node", "textContent", block));
      if (length > MOST || length > rest) return undefined;
      rest -= length;
      const said = words(block);
      if (said === "") continue;
      if (said.length > LONGEST || holdsAnother(block, input)) return undefined;
      return { words: deepest(block, said), block };
    }
    return undefined;
  };
}

/** The hidden controls of a page, the labels of each, and what may open a file field. */
export interface Candidates {
  readonly inputs: readonly {
    readonly input: unknown;
    readonly labels: readonly unknown[];
    /** What shows the words of a choice that has no label at all. */
    readonly beside: Near | undefined;
  }[];
  readonly openers: readonly unknown[];
  readonly says: readonly string[];
}

/** What a page's hidden controls are read by. */
export interface Tools {
  readonly kit: Kit;
  readonly look: Look;
  readonly words: Words;
  readonly groupsOf: GroupsOf;
  readonly asked: Asked;
}

interface Finding {
  readonly tools: Tools;
  readonly beside: Beside;
}

/** The controls of the page a read gives no ref, with the labels a person sees and can press. */
export function candidatesOnPage({ tools, beside: besideOf }: Finding): Candidates {
  const { kit, look, words, asked } = tools;
  const { call, listOf } = kit;
  const drawn = look.all.filter((each) => look.is(each, asked.drawn));
  const aroundDrawn = new Set(drawn.flatMap((each) => look.around(each).slice(1)));
  const stands = (label: unknown): boolean => {
    if (!look.drawn(label) || !look.takesPress(label) || words(label) === "") return false;
    if (look.is(label, asked.drawn) || aroundDrawn.has(label)) return false;
    const outside = look.around(label).slice(1);
    return !outside.some((each) => look.is(each, asked.leads) || look.is(each, asked.drawn));
  };
  const inputs = look.all
    .filter((each) => look.is(each, asked.hidden) && !(look.laid(each) && look.takesPress(each)))
    .map((input) => {
      const labels = listOf(call("HTMLInputElement", "labels", input));
      const beside =
        labels.length === 0 && !look.is(input, asked.file) ? besideOf(input) : undefined;
      const takes =
        beside !== undefined && stands(beside.words) && !look.is(beside.words, asked.leads);
      return { input, labels: labels.filter(stands), beside: takes ? beside : undefined };
    });
  const files = inputs.some(
    ({ input, labels }) => labels.length === 0 && look.is(input, asked.file),
  );
  const openers = files
    ? look.all.filter(
        (each) => look.is(each, asked.opener) && look.drawn(each) && look.takesPress(each),
      )
    : [];
  const says = openers.map((opener) => {
    if (look.is(opener, "input")) return String(call("HTMLInputElement", "value", opener));
    const aria = call("Element", "getAttribute", opener, "aria-label");
    return words(opener) || (typeof aria === "string" ? aria : "");
  });
  return { inputs, openers, says };
}

/** The search for what a page draws for a file field, among the openers that say they take one. */
export interface Search {
  /** The blocks around `element`, the nearest first, that hold no field but `file`. */
  readonly blocks: (element: unknown, file: unknown) => readonly unknown[];
  readonly openerOf: (file: unknown) => unknown;
}

export function searchOnPage({
  tools,
  found,
  taking,
}: {
  tools: Tools;
  found: Candidates;
  taking: readonly number[];
}): Search {
  const { kit, look, asked } = tools;
  const { around } = look;
  const labelled = new Set(
    found.inputs.flatMap(({ input, labels, beside }) => ((labels[0] ?? beside) ? [input] : [])),
  );
  const files = look.all.filter((each) => look.is(each, asked.file));
  const fields = look.all.filter(
    (each) => look.is(each, asked.field) && (look.laid(each) || labelled.has(each)),
  );
  const openers = found.openers.filter((_opener, index) => taking.includes(index));
  // Two that say they take a file, one not inside the other, may open two fields.
  const oneOf = (some: readonly unknown[]): unknown =>
    some.every((each) => around(each).includes(some[0])) ? some[0] : undefined;
  const blocks = (element: unknown, file: unknown): readonly unknown[] => {
    const outside = around(element).slice(1);
    const others = [...fields, ...files].filter((each) => each !== file);
    const end = outside.findIndex((block) => others.some((each) => around(each).includes(block)));
    return end === -1 ? outside : outside.slice(0, end);
  };
  const placeOf = new Map(look.all.map((each, index) => [each, index]));
  const at = (element: unknown): number => placeOf.get(element) ?? -1;
  // The stretch of the form around `file` that no field a person sees stands in.
  const nearby = (file: unknown): unknown => {
    const form = kit.call("HTMLInputElement", "form", file) ?? null;
    if (form === null) return undefined;
    const bounds = fields.filter((each) => each !== file).map(at);
    const from = Math.max(-1, ...bounds.filter((one) => one < at(file)));
    const to = Math.min(look.all.length, ...bounds.filter((one) => one > at(file)));
    const between = (each: unknown) => at(each) > from && at(each) < to;
    if (files.filter(between).length !== 1) return undefined;
    return oneOf(openers.filter((each) => between(each) && around(each).includes(form)));
  };
  const openerOf = (file: unknown): unknown => {
    for (const block of blocks(file, file)) {
      const inside = openers.filter((each) => around(each).includes(block));
      if (inside.length > 0) return oneOf(inside);
    }
    return nearby(file);
  };
  return { blocks, openerOf };
}

interface Asking {
  readonly tools: Tools;
  readonly found: Candidates;
  readonly search: Search;
}

/** Each hidden control of `found` with what the page draws for it. One with nothing is left out. */
export function pairsOnPage({ tools, found, search }: Asking): Pair[] {
  const pairs = found.inputs.flatMap(({ input, labels, beside }): Pair[] => {
    if (labels.length > 0) return [{ input, by: labels, guessed: false }];
    if (beside !== undefined)
      return [{ input, by: [beside.words], guessed: false, block: beside.block }];
    if (!tools.look.is(input, tools.asked.file)) return [];
    const opener = search.openerOf(input);
    return opener === undefined ? [] : [{ input, by: [opener], guessed: true }];
  });
  // One opener that may open two fields stands for neither.
  const uses = (by: unknown) => pairs.filter((pair) => pair.by.includes(by)).length;
  return tools.kit.state.unread ? [] : pairs.filter(({ by }) => by.every((one) => uses(one) === 1));
}

/**
 * What the read shows of each hidden control: its role, its name and its state, or nothing when the
 * page kept a part of it back.
 */
export function shownOnPage(pairs: readonly Pair[], { tools, found, search }: Asking) {
  const { kit, look, words, asked } = tools;
  const spoken = (by: unknown) => found.says[found.openers.indexOf(by)] ?? words(by);
  // The words right before what stands for a file field ask for the file, as "Certificate" does.
  const question = (by: unknown, file: unknown): string => {
    for (const block of search.blocks(by, file)) {
      const before = words(block, by);
      if (before !== "") return before.slice(-200);
    }
    return "";
  };
  const shown = pairs.map(({ input, by }) => {
    const file = look.is(input, asked.file);
    const type = look.is(input, '[type="radio" i]') ? "radio" : "checkbox";
    const choice = look.is(input, '[role="switch" i]') ? "switch" : type;
    const drawn = by.map(spoken);
    const asks = file ? question(by[0], input) : "";
    const mixed = kit.call("HTMLInputElement", "indeterminate", input) === true;
    const checked = kit.call("HTMLInputElement", "checked", input) === true;
    const needed =
      kit.call("HTMLInputElement", "required", input) === true ||
      look.is(input, '[aria-required="true"]');
    const marks = [
      ...(!file && (mixed || checked) ? [mixed ? "checked=mixed" : "checked"] : []),
      ...(look.is(input, ":disabled") ? ["disabled"] : []),
      ...(needed ? ["required"] : []),
    ];
    return {
      role: file ? "button" : choice,
      name: [...(asks === "" ? [] : [asks]), ...drawn].join(" ").slice(0, 900),
      drawn: drawn.map((each) => each.slice(0, 900)),
      marks,
      inTree: look.inTree(input),
    };
  });
  return kit.state.unread ? null : shown;
}

/**
 * What the page says of each hidden control itself: its attributes, and the groups it and what is
 * drawn for it stand in. Nothing when the page kept a part of it back.
 */
export function ownOnPage(pairs: readonly Pair[], { kit, groupsOf }: Tools) {
  const said = (element: unknown, name: string): string | null => {
    const value = kit.call("Element", "getAttribute", element, name);
    return typeof value === "string" ? value : null;
  };
  const own = pairs.map(({ input, by, guessed, block }) => ({
    groups: [...new Set([input, ...by].flatMap(groupsOf))],
    type: said(input, "type"),
    autocomplete: said(input, "autocomplete"),
    placeholder: said(input, "placeholder"),
    saysState: ["aria-checked", "aria-pressed"].some((name) => said(input, name) !== null),
    words: ["id", "name", "aria-label"].map((name) => said(input, name) ?? "").join(" "),
    accept: said(input, "accept"),
    guessed,
    pressed: block !== undefined,
  }));
  return kit.state.unread ? null : own;
}

/**
 * Where `element` stands to each control of `pairs` that is in the tree, or else to what is drawn
 * for it: a letter each, "i" for the same element, "h" for one that holds it, "b" for one before it
 * and "a" for one after it. Nothing when the page kept a part of that back.
 */
export function sidesOnPage(
  element: unknown,
  { tools, pairs, inTree }: { tools: Tools; pairs: readonly Pair[]; inTree: readonly boolean[] },
): string | null {
  const { kit, look } = tools;
  const mine = look.around(element);
  const placeOf = new Map(mine.map((each, index) => [each, index]));
  const sides = pairs.map(({ input, by }, index) => {
    const chain = look.around(inTree[index] === true ? input : by[0]);
    const at = chain.findIndex((each) => placeOf.has(each));
    if (chain[at] === element) return at === 0 ? "i" : "h";
    // One inside the label comes after its start, and so does one no common block orders.
    if (at < 1) return "a";
    const own = mine[(placeOf.get(chain[at]) ?? 0) - 1];
    const order = kit.call("Node", "compareDocumentPosition", chain[at - 1], own);
    return (Number(order) & 2) === 2 ? "b" : "a";
  });
  return kit.state.unread ? null : sides.join("");
}
