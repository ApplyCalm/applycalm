// Finds what a page shows beside a radio button or a box it hides and gives no label: the words of
// the block that holds nothing else, or of the choice's own part of a block that holds several. Each
// function runs in the page, so it calls nothing outside (labelled-page.ts).
import type { Tools } from "./labelled-page.ts";

/** What shows the words beside a hidden choice with no label, and what holds both. */
export interface Near {
  readonly words: unknown;
  readonly block: unknown;
}

export type Beside = (input: unknown) => Near | undefined;

/** What else stands in the blocks around the hidden choices of a page. */
export interface Others {
  /** How many fields, buttons and labels of a field `block` holds or is, the choices included. */
  readonly count: (block: unknown) => number;
  /** Whether a person presses some words in `block`, which are not around `input`, by themselves. */
  readonly pressed: (block: unknown, input?: unknown) => boolean;
  /** The hidden choices with no label that `block` holds or is. */
  readonly choices: (block: unknown) => readonly unknown[];
}

export function othersOnPage({ kit, look, words, asked }: Tools): Others {
  const { call, listOf } = kit;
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
  const pressable = look.all.filter((each) => look.is(each, asked.pressable));
  const pressed = (block: unknown, input?: unknown): boolean =>
    pressable.some(
      (each) =>
        look.around(each).includes(block) &&
        (input === undefined || !look.around(input).includes(each)) &&
        words(each) !== "",
    );
  const unlabelled = look.all.filter(
    (each) =>
      look.is(each, asked.hidden) &&
      !look.is(each, asked.file) &&
      !(look.laid(each) && look.takesPress(each)) &&
      listOf(call("HTMLInputElement", "labels", each)).length === 0,
  );
  const choices = (block: unknown) =>
    unlabelled.filter((each) => look.around(each).includes(block));
  return { count: (block) => held.get(block) ?? 0, pressed, choices };
}

/** A node of a block that holds several choices. */
interface Item {
  readonly node: unknown;
  /** The hidden choice the node is, or holds with no words. */
  readonly input?: unknown;
  /** Its type or its tag, and whether it shows words. */
  readonly kind: string;
  readonly said: string;
  readonly classes: readonly string[];
}

/** The nodes of a block a person sees, in stretches that no other field, button or choice parts. */
export type Items = (block: unknown) => readonly (readonly Item[])[];

export function itemsOnPage({ tools, others }: { tools: Tools; others: Others }): Items {
  const { kit, look, words, asked } = tools;
  const { call, listOf } = kit;
  // Nothing for what no one sees, for a star and a mark between two and for a message that comes and
  // goes, and null for another control.
  const itemOf = (node: unknown): Item | null | undefined => {
    const type = call("Node", "nodeType", node);
    if (type !== 1 && type !== 3) return undefined;
    const said = words(node);
    const mark = said !== "" && !/[\p{L}\p{N}]/u.test(said);
    if (type === 3)
      return said === "" || mark ? undefined : { node, kind: "text", said, classes: [] };
    const count = others.count(node);
    const [input] = count === 1 && (said === "" || mark) ? others.choices(node) : [];
    if (input !== undefined) {
      const radio = look.is(input, '[type="radio" i]');
      return { node, input, kind: radio ? "radio" : "checkbox", said: "", classes: [] };
    }
    if (count > 0 || others.pressed(node)) return null;
    if (mark || look.is(node, asked.message) || (said === "" && !look.laid(node))) return undefined;
    const named = call("Element", "getAttribute", node, "class");
    const classes = typeof named === "string" ? named.split(/\s+/).filter((each) => each) : [];
    const tag = String(call("Element", "localName", node));
    return { node, kind: said === "" ? tag : `${tag} words`, said, classes };
  };
  return (block) => {
    const shadow = call("Element", "shadowRoot", block) ?? null;
    if (shadow !== null || look.is(block, "label")) return [];
    const runs: Item[][] = [[]];
    for (const node of listOf(call("Node", "childNodes", block))) {
      const item = itemOf(node);
      if (item === null) runs.push([]);
      else if (item !== undefined) runs.at(-1)?.push(item);
    }
    return runs;
  };
}

/** The part of a block that is one choice's alone. */
export interface Own {
  readonly input: unknown;
  readonly nodes: readonly Item[];
}

/** The own part of each choice of a stretch, as `Items` gives it, or none where that is not clear. */
export type Sorted = (run: readonly Item[]) => readonly Own[];

/**
 * Tells which nodes of a stretch belong to which of its choices. Each choice has as many, of the
 * same kinds, and all of them after it or all of them before it. Where both would fit, as for a
 * question or a note of the same kind, the side whose words share more classes is theirs.
 */
export function sortedOnPage(): Sorted {
  return (run) => {
    const places = run.flatMap(({ input }, at) => (input === undefined ? [] : [at]));
    const choices = places.flatMap((at) => run[at] ?? []);
    if (choices.length < 2 || new Set(choices.map(({ kind }) => kind)).size > 1) return [];
    // What stands before the first choice, and what comes after each up to the next.
    const [lead = [], ...after] = [-1, ...places].map((at, index) =>
      run.slice(at + 1, places[index]),
    );
    const size = after[0]?.length ?? 0;
    const behind = after.map((gap, at) => (at === after.length - 1 ? gap.slice(0, size) : gap));
    const before = [lead.slice(Math.max(0, lead.length - size)), ...after.slice(0, -1)];
    const [best, other] = [behind, before]
      .map((gaps) => {
        const first = gaps[0] ?? [];
        const shared = first.flatMap(({ classes }, at) =>
          classes.filter((name) => gaps.every((gap) => gap[at]?.classes.includes(name) === true)),
        );
        const kinds = new Set(gaps.map((gap) => gap.map(({ kind }) => kind).join()));
        const fits = kinds.size === 1 && first.some(({ said }) => said !== "");
        return { gaps, fits, shared: shared.length };
      })
      .filter(({ fits }) => fits)
      .toSorted((one, two) => two.shared - one.shared);
    if (best === undefined || best.shared === other?.shared) return [];
    return choices.map(({ input }, at) => ({ input, nodes: best.gaps[at] ?? [] }));
  };
}

/** How much of the page's words may still be read for blocks of one kind. */
export interface Purse {
  /** Takes `length` from it, and says whether as much was left. */
  readonly spend: (length: number) => boolean;
  /** Takes the words of `block` from it, unless the block has too many. */
  readonly afford: (block: unknown) => boolean;
}

/**
 * The purse of the blocks of one choice, and another of those that several share, so that a long
 * list leaves the words of a choice on its own, and the labels of the others, to be read.
 */
export function pursesOnPage({ kit }: Tools): { readonly alone: Purse; readonly shared: Purse } {
  // The text of a block with its scripts. Reading the words of more takes too long.
  const MOST = 5000;
  const purse = (): Purse => {
    let rest = 4 * MOST;
    const spend = (length: number): boolean => {
      rest -= length;
      return rest >= 0;
    };
    const afford = (block: unknown): boolean => {
      const text = String(kit.call("Node", "textContent", block)).replaceAll(/\s+/g, " ");
      return text.length <= MOST && text.length <= rest && spend(text.length);
    };
    return { spend, afford };
  };
  return { alone: purse(), shared: purse() };
}

interface Sharing {
  readonly others: Others;
  readonly itemsOf: Items;
  readonly sort: Sorted;
  readonly purse: Purse;
}

/** The own part of `input` in `block`, which holds several choices. */
export type Shares = (block: unknown, input: unknown) => Own | undefined;

export function sharesOnPage({ others, itemsOf, sort, purse }: Sharing): Shares {
  // Each block is sorted once, as every choice in it asks for its own part.
  const sorted = new Map<unknown, readonly Own[]>();
  return (block, input) => {
    const reads = sorted.has(block) || (others.choices(block).length > 1 && purse.afford(block));
    const owns = sorted.get(block) ?? (reads ? itemsOf(block).flatMap(sort) : []);
    sorted.set(block, owns);
    return owns.find((each) => each.input === input);
  };
}

interface Asking {
  readonly tools: Tools;
  readonly others: Others;
  readonly sharesOf: Shares;
  readonly purses: ReturnType<typeof pursesOnPage>;
}

/**
 * Finds the words beside a choice with no label: those of the nearest block that shows any and holds
 * nothing else they may belong to, or of its own part of one that holds several choices. A tick
 * presses them as a person does, so it turns the choice only where the page's own script does that,
 * and never a trap for programs.
 */
export function besideOnPage({ tools, others, sharesOf, purses }: Asking): Beside {
  const { kit, look, words, asked } = tools;
  const { call, listOf } = kit;
  // The read leaves out a name past this, so the guard could not judge the rest of the words.
  const LONGEST = 900;
  // A person's click goes up from the words themselves. No label is pressed (click.ts), so for one
  // with no field it goes up from what holds it.
  const deepest = (block: unknown, said: string, { spend }: Purse): unknown => {
    let at = block;
    // Each step reads the words once more.
    while (spend(said.length)) {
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
    return at;
  };
  const apart = (block: unknown, input: unknown): Near | undefined => {
    const own = sharesOf(block, input);
    const showing = own?.nodes.filter((each) => each.said !== "") ?? [];
    const [one] = showing;
    // Words of no element of their own are pressed on the block, which tells no choice from another.
    if (own === undefined || one === undefined || showing.length > 1 || one.kind === "text")
      return undefined;
    const nowhere = look.is(one.node, "label") || look.style(one.node, "display") === "contents";
    if (nowhere || one.said.length > LONGEST) return undefined;
    return { words: deepest(one.node, one.said, purses.shared), block };
  };
  return (input) => {
    if (look.around(input).some((each) => look.is(each, asked.item))) return undefined;
    for (const block of look.around(input).slice(1)) {
      if (look.is(block, asked.whole)) return undefined;
      if (others.count(block) !== 1) return apart(block, input);
      if (look.is(block, "label")) continue;
      if (!purses.alone.afford(block)) return undefined;
      const said = words(block);
      // A mark beside a box, as a "✓" drawn for it, says nothing of it.
      if (!/[\p{L}\p{N}]/u.test(said)) continue;
      if (said.length > LONGEST || others.pressed(block, input)) return undefined;
      return { words: deepest(block, said, purses.alone), block };
    }
    return undefined;
  };
}
