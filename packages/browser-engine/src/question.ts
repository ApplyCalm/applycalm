// What stands around a button that shows an answer, read on the live page: the words of its
// question, and whether it is one answer of several, as Yes beside No is (ARCHITECTURE §4.4). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { asksNothing, type Seen, tellsHow } from "./elements.ts";
import { type Kit, kitOnPage } from "./written.ts";

/** Words of the page, or a control: whether it is a button, and one like the button asked about. */
const Item = Schema.Union([
  Schema.String,
  Schema.Struct({ button: Schema.Boolean, alike: Schema.Boolean }),
]);
type Item = typeof Item.Type;
type ItemsOf = (node: unknown) => Item[];

/** What stands in one block before the button and after it, each side's nearest element first. */
const Level = Schema.Struct({
  before: Schema.Array(Schema.Array(Item)),
  after: Schema.Array(Schema.Array(Item)),
});
export type Level = typeof Level.Type;

const Surroundings = Schema.Struct({
  /** The blocks around the button, the nearest first. */
  levels: Schema.Array(Level),
  /** Whether the walk ended where it should, and not where the page kept its words from it. */
  whole: Schema.Boolean,
});

/** What stands around a button that shows an answer. */
export interface Around {
  /** The words before it, back to the field before, in the nearest block that asks something. */
  readonly words: string;
  /** Whether those words ask something, as "Required" alone does not. */
  readonly asks: boolean;
  /** Whether another button that shows an answer stands beside it, each one on its own. */
  readonly paired: boolean;
}

interface Selectors {
  readonly buttons: string;
  readonly fields: string;
  readonly silent: string;
  readonly alike: string;
}

const SELECTORS = {
  buttons:
    'button, [role~="button" i], input[type="button" i], input[type="submit" i], input[type="image" i], input[type="reset" i]',
  fields:
    'input, select, textarea, [role~="radio" i], [role~="checkbox" i], [role~="switch" i], [role~="textbox" i], [role~="combobox" i], [role~="listbox" i]',
  silent: 'script, style, template, noscript, input[type="hidden" i]',
};

/** The other answers to the question of a button of each role. */
const ALIKE: ReadonlyMap<string, string> = new Map([
  ["button", '[aria-pressed="true"], [aria-pressed="false"]'],
  ["radio", '[role~="radio" i], input[type="radio" i]'],
  ["checkbox", '[role~="checkbox" i], input[type="checkbox" i]'],
  ["switch", '[role~="switch" i]'],
]);

const readSurroundings = Schema.decodeUnknownSync(Surroundings);

/** Gives the words and the controls inside a node, in the page's order, into open shadow roots. */
function itemsOnPage(_: unknown, { kit, selectors }: { kit: Kit; selectors: Selectors }): ItemsOf {
  const { call, listOf, charge, state } = kit;
  const is = (node: unknown, selector: string) =>
    call("Element", "matches", node, selector) === true;
  // The label of a button is that answer's own words, and not the question's.
  const namesButton = (node: unknown): boolean => {
    if (!is(node, "label")) return false;
    const control = call("HTMLLabelElement", "control", node);
    return control !== null && is(control, selectors.buttons);
  };
  const itemsOf: ItemsOf = (node) => {
    charge(1);
    const type = call("Node", "nodeType", node);
    if (type === 3) {
      const text = call("Node", "nodeValue", node);
      if (typeof text !== "string") return [];
      charge(text.length);
      return [text];
    }
    if (state.unread || type !== 1 || is(node, selectors.silent)) return [];
    const button = is(node, selectors.buttons);
    if (button || is(node, selectors.fields)) return [{ button, alike: is(node, selectors.alike) }];
    if (namesButton(node)) return [];
    const shadow = call("Element", "shadowRoot", node);
    const inside = shadow === null ? [] : listOf(call("Node", "childNodes", shadow));
    return [...inside, ...listOf(call("Node", "childNodes", node))].flatMap(itemsOf);
  };
  return itemsOf;
}

/**
 * Reads outwards from `node`, block by block, until a control of another kind stands before it and,
 * when `pairs`, the buttons beside it are found.
 */
function aroundOnPage(
  node: unknown,
  { kit, itemsOf, pairs }: { kit: Kit; itemsOf: ItemsOf; pairs: boolean },
): typeof Surroundings.Encoded {
  const { call, state } = kit;
  const blocksOn = (side: "previousSibling" | "nextSibling", from: unknown): Item[][] => {
    const blocks: Item[][] = [];
    let at = call("Node", side, from);
    while (at !== null && at !== undefined && !state.unread) {
      blocks.push(itemsOf(at));
      at = call("Node", side, at);
    }
    return blocks;
  };
  const has = (blocks: Item[][], is: (one: { button: boolean; alike: boolean }) => boolean) =>
    blocks.some((items) => items.some((item) => typeof item !== "string" && is(item)));
  const levels: { before: Item[][]; after: Item[][] }[] = [];
  let [ended, beside] = [false, !pairs];
  let at = node;
  while (at !== null && at !== undefined && !(ended && beside)) {
    const before = blocksOn("previousSibling", at);
    const after = beside ? [] : blocksOn("nextSibling", at);
    if (state.unread) break;
    levels.push({ before, after });
    ended ||= has(before, ({ alike }) => !alike);
    beside ||= has([...before, ...after], ({ button }) => button);
    const up = call("Element", "assignedSlot", at) ?? call("Node", "parentNode", at);
    // A shadow root is a fragment, and the page goes on around its host.
    at = call("Node", "nodeType", up) === 11 ? call("ShadowRoot", "host", up) : up;
    if (call("Node", "nodeType", at) !== 1) break;
  }
  return { levels, whole: !state.unread };
}

/** Whether a block's buttons are answers to one question, or nothing when it holds none. */
function pairIn({ before, after }: Level): boolean | undefined {
  const buttons = [...before, ...after].map((items) =>
    items.flatMap((item) => (typeof item !== "string" && item.button ? [item] : [])),
  );
  if (buttons.every(({ length }) => length === 0)) return undefined;
  // A block with several is another question, so a button beside it answers none.
  return buttons.every(({ length }) => length < 2) && buttons.some(([one]) => one?.alike === true);
}

/** What the words and controls around a button of `role` named `name` say, or that none tells. */
export function aroundIn(
  { levels, whole }: typeof Surroundings.Type,
  { role, name }: Pick<Seen, "role" | "name">,
): Around | "unread" {
  const words: string[] = [];
  // The words since the last answer beside it. A radio button is one answer of several, so its own
  // label is no question, and another's stands before or after that one.
  let since: string[] = [];
  const asks = (): boolean => {
    const said = since.filter((one) => role !== "radio" || one.trim() !== name);
    const letters = /\p{L}/u.test(said.join(""));
    return letters && !asksNothing(said.join(" ")) && said.some((one) => !asksNothing(one));
  };
  let ended = false;
  let paired = role === "button" ? undefined : false;
  const found = (): Around => ({
    words: words
      .filter((one) => !tellsHow(one))
      .join(" ")
      .replaceAll(/\s+/g, " ")
      .trim(),
    asks: asks(),
    paired: paired === true,
  });
  for (const level of levels) {
    paired ??= pairIn(level);
    for (const item of ended ? [] : level.before.flatMap((items) => items.toReversed())) {
      if (typeof item === "string") {
        words.unshift(item);
        since.unshift(item);
      } else if (!item.alike || (role !== "radio" && asks())) {
        ended = true;
        break;
      } else since = [];
    }
    ended ||= asks();
    if (ended && paired !== undefined) return found();
  }
  return whole ? found() : "unread";
}

/** What stands around `element`, a button that shows an answer, or that the page kept it back. */
export async function aroundOf(element: ElementHandle, seen: Seen): Promise<Around | "unread"> {
  const alike = ALIKE.get(seen.role);
  if (alike === undefined) return "unread";
  const kit = await element.evaluateHandle(kitOnPage);
  const items = await element.evaluateHandle(itemsOnPage, {
    kit,
    selectors: { ...SELECTORS, alike },
  });
  try {
    const pairs = seen.role === "button";
    const read = await element.evaluate(aroundOnPage, { kit, itemsOf: items, pairs });
    return aroundIn(readSurroundings(read), seen);
  } finally {
    await Promise.all([kit.dispose(), items.dispose()]);
  }
}
