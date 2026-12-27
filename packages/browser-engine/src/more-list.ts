// Whether a control stands right after a list of links, as the button that shows more of a list does
// and one that unfolds a text does not (guard/more-names.ts, ARCHITECTURE §4.4). A change here is
// the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

// Links of these lead around the site and list nothing.
const MENU = 'nav, [role="navigation" i], [role="menu" i], [role="menubar" i]';
// So does a list in one of these, though a card of a list may have one of its own.
const ENDS = "header, footer";
// Fewer links side by side are as likely a card's or a sentence's.
const FEWEST_ITEMS = 3;
// How many letters may stand between, as in "Showing 1-20 of 120 jobs for baker in Cork".
const MOST_BETWEEN = 60;

interface Asked {
  readonly kit: Kit;
  readonly menu: string;
  readonly ends: string;
  readonly fewest: number;
  readonly most: number;
}

/**
 * Whether the last link before `node` stands in an item of a list that ends right before it: a
 * parent with at least `fewest` children that each hold a link of one site to a page of its own.
 */
function afterListOnPage(node: unknown, { kit, menu, ends, fewest, most }: Asked): unknown {
  const { call, listOf, state } = kit;
  const holds = (outer: unknown, inner: unknown) => call("Node", "contains", outer, inner) === true;
  const isBefore = (one: unknown) =>
    (Number(call("Node", "compareDocumentPosition", one, node)) & 4) !== 0 && !holds(one, node);
  const root = call("Node", "getRootNode", node);
  const kind = call("Node", "nodeType", root) === 11 ? "DocumentFragment" : "Document";
  const last = listOf(call(kind, "querySelectorAll", root, "a[href]"))
    .filter((one) => (call("Element", "closest", one, menu) ?? null) === null)
    .findLast(isBefore);
  if (last === undefined) return false;
  const siteOf = (link: unknown) => String(call("HTMLAnchorElement", "origin", link));
  // Links side by side with nothing around them are a row of links. One around a card is an item.
  const linksIn = (item: unknown): unknown[] => {
    if (call("Element", "matches", item, "a[href]") !== true)
      return listOf(call("Element", "querySelectorAll", item, "a[href]"));
    return Number(call("Element", "childElementCount", item)) > 0 ? [item] : [];
  };
  const isList = (of: unknown): boolean => {
    const items = listOf(call("Element", "children", of))
      .filter((one) => !holds(one, node))
      .map(linksIn);
    // A card may end with a link to its company, so any of its links can be the one that counts.
    return [...new Set(items.flat().map(siteOf))].some((site) => {
      const links = items.map((each) => each.filter((one) => siteOf(one) === site));
      const cards = links.filter((each) => each.length > 0).length;
      const pages = new Set(links.flat().map((one) => call("HTMLAnchorElement", "href", one)));
      return site !== "null" && Math.min(cards, pages.size) >= fewest && cards * 2 >= items.length;
    });
  };
  let item: unknown = last;
  let list = call("Node", "parentElement", item) ?? null;
  while (list !== null && !isList(list)) {
    if (holds(list, node) || state.unread) return false;
    [item, list] = [list, call("Node", "parentElement", list) ?? null];
  }
  if (list === null || (call("Element", "closest", list, ends) ?? null) !== null) return false;
  const between = call("Document", "createRange", call("Node", "ownerDocument", node));
  call("Range", "setStartAfter", between, item);
  call("Range", "setEndBefore", between, node);
  const words = String(call("Range", "toString", between)).replaceAll(/\s/g, "");
  return !state.unread && words.length <= most;
}

/** Whether `element` stands right after a list of links. What can't be read is no list. */
export async function isAfterList(element: ElementHandle): Promise<boolean> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const asked = { kit, menu: MENU, ends: ENDS, fewest: FEWEST_ITEMS, most: MOST_BETWEEN };
    return (await element.evaluate(afterListOnPage, asked)) === true;
  } finally {
    await kit.dispose();
  }
}
