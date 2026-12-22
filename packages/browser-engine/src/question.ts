// What stands around a button that shows an answer, read on the live page: the words of its
// question, and whether it is one answer of several, as Yes beside No is (ARCHITECTURE §4.4). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

/** What stands around a button that shows an answer. */
export interface Around {
  /** The words before it, back to the field before, in the nearest block that has any. */
  readonly words: string;
  /** Whether another button that shows an answer stands beside it, each one on its own. */
  readonly paired: boolean;
}

/** Words of the page, or a control: whether it is a button, and one like the button asked about. */
type Item = string | { readonly button: boolean; readonly alike: boolean };
type ItemsOf = (node: unknown) => Item[];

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

const readAround = Schema.decodeUnknownSync(
  Schema.NullOr(Schema.Struct({ words: Schema.String, paired: Schema.Boolean })),
);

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
 * Reads outwards from `node`, block by block, until the words of its question and, when `pairs`,
 * the buttons beside it are found. It gives nothing when the page kept its words from the walk.
 */
function aroundOnPage(
  node: unknown,
  { kit, itemsOf, pairs }: { kit: Kit; itemsOf: ItemsOf; pairs: boolean },
): Around | null {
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
  const words: string[] = [];
  const told = () => /\p{L}/u.test(words.join(""));
  let [ended, paired] = [false, pairs ? undefined : false];
  let at = node;
  while (at !== null && at !== undefined && !state.unread) {
    const before = blocksOn("previousSibling", at);
    if (paired === undefined) {
      const buttons = [...before, ...blocksOn("nextSibling", at)].map((items) =>
        items.flatMap((item) => (typeof item !== "string" && item.button ? [item] : [])),
      );
      // A block with several is another question, so a button beside it answers none.
      if (buttons.some(({ length }) => length > 0))
        paired =
          buttons.every(({ length }) => length < 2) && buttons.some(([one]) => one?.alike === true);
    }
    for (const item of before.flatMap((items) => items.toReversed())) {
      if (ended) break;
      if (typeof item === "string") words.unshift(item);
      else ended = told() || !item.alike;
    }
    ended ||= told();
    if (ended && paired !== undefined) break;
    const up = call("Element", "assignedSlot", at) ?? call("Node", "parentNode", at);
    // A shadow root is a fragment, and the page goes on around its host.
    at = call("Node", "nodeType", up) === 11 ? call("ShadowRoot", "host", up) : up;
    if (call("Node", "nodeType", at) !== 1) break;
  }
  if (state.unread) return null;
  return { words: words.join(" ").replaceAll(/\s+/g, " ").trim(), paired: paired === true };
}

/** What stands around `element`, a button of `role` that shows an answer, or nothing unread. */
export async function aroundOf(element: ElementHandle, role: string): Promise<Around | null> {
  const alike = ALIKE.get(role);
  if (alike === undefined) return null;
  const kit = await element.evaluateHandle(kitOnPage);
  const items = await element.evaluateHandle(itemsOnPage, {
    kit,
    selectors: { ...SELECTORS, alike },
  });
  try {
    const pairs = role === "button";
    return readAround(await element.evaluate(aroundOnPage, { kit, itemsOf: items, pairs }));
  } finally {
    await Promise.all([kit.dispose(), items.dispose()]);
  }
}
