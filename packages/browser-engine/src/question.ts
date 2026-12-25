// What stands around a button that shows an answer, read on the live page: the words of its
// question, and whether it is one answer of several, as Yes beside No is (ARCHITECTURE §4.4). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { saysChoose } from "./answer-words.ts";
import { asksNothing, type Seen, spaced, tellsHow } from "./elements.ts";
import { type Kit, kitOnPage } from "./written.ts";

/**
 * Words of the page, the words of an answer's own label, or a control: whether it is a button, and
 * one like the button asked about.
 */
const Item = Schema.Union([
  Schema.String,
  Schema.Struct({ own: Schema.String }),
  Schema.Struct({ button: Schema.Boolean, alike: Schema.Boolean }),
]);
type Item = typeof Item.Type;
type Control = Exclude<Item, string | { readonly own: string }>;
type ItemsOf = (node: unknown) => Item[];

/** What stands in one block before the button and after it, each side's nearest element first. */
const Level = Schema.Struct({
  before: Schema.Array(Schema.Array(Item)),
  after: Schema.Array(Schema.Array(Item)),
  /** The name an `aria-label` or an `aria-labelledby` gives the block, or "". */
  named: Schema.String,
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
  /** Whether those words, or the name of a group no field stands in before it, ask something. */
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

// Words that start by saying what to choose, as "Choose your year" under "Year of birth" does.
const CHOOSE =
  /^\s*(?:(?:please|يرجى|الرجاء)\s+)?(?:select|choose|pick|tick|check|mark|indicate|اختر|اختاري?|اختيار|حدد|حددي|تحديد)(?![\p{L}\p{M}])/iu;

/** Whether `text` starts by saying what to choose, in any language. */
export const asksToChoose = (text: string): boolean => CHOOSE.test(text) || saysChoose(text);

const readSurroundings = Schema.decodeUnknownSync(Surroundings);

/** Gives the words and the controls inside a node, in the page's order, into open shadow roots. */
function itemsOnPage(_: unknown, { kit, selectors }: { kit: Kit; selectors: Selectors }): ItemsOf {
  const { call, listOf, charge, state } = kit;
  const is = (node: unknown, selector: string) =>
    call("Element", "matches", node, selector) === true;
  // A label beside its button that says what the button says, or that names a button with no words,
  // is that answer's own, and not the question's. It gives what the label says more, or "".
  const ownLabel = (node: unknown): string | undefined => {
    if (!is(node, "label")) return undefined;
    const control = call("HTMLLabelElement", "control", node);
    if (control === null || !is(control, selectors.buttons)) return undefined;
    if (call("Node", "contains", node, control) !== false) return undefined;
    const [says, holds] = [node, control].map((one) => {
      const text = is(one, "input")
        ? call("HTMLInputElement", "value", one)
        : call("Node", "textContent", one);
      return typeof text === "string" ? text.trim() : undefined;
    });
    if (says === undefined || holds === undefined) return undefined;
    const [label, button] = [says.toLowerCase(), holds.toLowerCase()];
    if (button.startsWith(label)) return "";
    return label.startsWith(button) ? says : undefined;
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
    const own = ownLabel(node);
    if (own !== undefined) return own === "" ? [] : [{ own }];
    const shadow = call("Element", "shadowRoot", node);
    const inside = shadow === null ? [] : listOf(call("Node", "childNodes", shadow));
    return [...inside, ...listOf(call("Node", "childNodes", node))].flatMap(itemsOf);
  };
  return itemsOf;
}

/**
 * Reads outwards from `node`, block by block, until another field stands before it and, when
 * `pairs`, the buttons beside it are found.
 */
function aroundOnPage(
  node: unknown,
  { kit, itemsOf, pairs }: { kit: Kit; itemsOf: ItemsOf; pairs: boolean },
): typeof Surroundings.Encoded {
  const { call, state } = kit;
  const nameOf = (block: unknown): string => {
    if (call("Node", "nodeType", block) !== 1) return "";
    // An id no element has names nothing, and the block's own label then does.
    const named = kit.idRefs(block, "aria-labelledby").filter((one) => (one ?? null) !== null);
    const by = named.map((one) => call("Node", "textContent", one));
    const said = by.length > 0 ? by : [call("Element", "getAttribute", block, "aria-label")];
    const name = said.filter((one) => typeof one === "string").join(" ");
    kit.charge(name.length);
    return name;
  };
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
    blocks.some((items) =>
      items.some((item) => typeof item !== "string" && "button" in item && is(item)),
    );
  const levels: { before: Item[][]; after: Item[][]; named: string }[] = [];
  let [ended, beside] = [false, !pairs];
  let at = node;
  while (at !== null && at !== undefined && !(ended && beside)) {
    const before = blocksOn("previousSibling", at);
    const after = beside ? [] : blocksOn("nextSibling", at);
    if (state.unread) break;
    levels.push({ before, after, named: nameOf(call("Node", "parentNode", at)) });
    ended ||= has(before, ({ button, alike }) => !button && !alike);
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
    items.flatMap((item) =>
      typeof item !== "string" && "button" in item && item.button ? [item] : [],
    ),
  );
  if (buttons.every(({ length }) => length === 0)) return undefined;
  // A block with several is another question, so a button beside it answers none.
  return buttons.every(({ length }) => length < 2) && buttons.some(([one]) => one?.alike === true);
}

/** What the words and controls around a button of `role` named `name` say, or that none tells. */
export function aroundIn(
  { levels, whole }: typeof Surroundings.Type,
  { role, name, groups = [] }: Pick<Seen, "role" | "name" | "groups">,
): Around | "unread" {
  const words: string[] = [];
  // The words since the last answer beside it.
  let since: string[] = [];
  // A radio button or a box may be one answer of several, so its own label is no question.
  const choice = role !== "button";
  const label = (one: string) => choice && one.trim() === name;
  /** Whether those words, as one text and in some part, pass `test`. */
  const tell = (test: (text: string) => boolean): boolean => {
    const said = label(since.join("")) ? [] : since.filter((one) => !label(one));
    const joined = said.join(" ");
    return /\p{L}/u.test(joined) && test(joined) && said.some(test);
  };
  const asks = () => tell((text) => !asksNothing(text));
  // The question itself may stand further out than words that say what to choose.
  const settles = () => tell((text) => !asksNothing(text) && !asksToChoose(text));
  const ends = ({ button, alike }: Control): boolean => {
    // A button such as "?" for help stands in a question, or after the words of the one before.
    if (!alike) return !button || settles();
    return !choice && asks();
  };
  let ended = false;
  let grouped = false;
  let paired = choice ? false : undefined;
  const found = (): Around => ({
    words: spaced(words.filter((one) => !tellsHow(one)).join(" ")),
    asks: asks() || grouped,
    paired: paired === true,
  });
  for (const level of levels) {
    paired ??= pairIn(level);
    // Words beside another such choice may be that one's label, so they end no search.
    let labels = false;
    for (const item of ended ? [] : level.before.flatMap((items) => items.toReversed())) {
      if (typeof item === "string") {
        words.unshift(item);
        since.unshift(item);
        continue;
      }
      // What an answer says asks nothing, and may still tell that the question is a private one.
      if ("own" in item) {
        words.unshift(item.own);
        continue;
      }
      ended = ends(item);
      if (ended) break;
      if (!item.alike) continue;
      labels = choice;
      since = [];
    }
    // A group further out than another field may ask what that field does.
    const named = level.named.replaceAll(/\s+/g, " ").trim();
    grouped ||= !ended && groups.includes(named) && !asksNothing(named);
    ended ||= !labels && settles();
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
