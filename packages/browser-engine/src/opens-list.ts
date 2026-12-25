// Whether a button's own marks say that it opens a list box, as a field that shows its answer on a
// button does, and what the read shows beside such a button, as it shows beside a field. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle, Page } from "playwright-core";
import { type Seen, withLists } from "./elements.ts";
import { BATCH, withElement } from "./links.ts";
import { type Kit, kitOnPage } from "./written.ts";

interface Marks {
  readonly opens: boolean;
  /** Whether the page names the button by more than it shows, which may be the answer it holds. */
  readonly named: boolean;
}

function marksOnPage(node: unknown, { call, idRefs, labelledBy, listOf, state }: Kit): Marks {
  const said = (element: unknown, name: string): string[] => {
    const words = call("Element", "getAttribute", element, name);
    return typeof words === "string" ? words.toLowerCase().split(/\s+/) : [];
  };
  // "true" says a menu, whose items are commands.
  const opens =
    said(node, "aria-haspopup").includes("listbox") ||
    ["aria-controls", "aria-owns"]
      .flatMap((name) => idRefs(node, name))
      .filter((named) => named !== null && named !== undefined)
      .some((named) => said(named, "role").includes("listbox"));
  const button = call("Element", "localName", node) === "button";
  const labels = button ? listOf(call("HTMLButtonElement", "labels", node)) : [];
  const shown = (element: unknown): string => {
    const text = call("Node", "textContent", element);
    return typeof text === "string" ? text.replaceAll(/\s/g, "") : "";
  };
  const words = [
    said(node, "aria-label").join(""),
    ...[...labelledBy(node), ...labels].map((label) => shown(label).toLowerCase()),
  ];
  const own = shown(node).toLowerCase();
  const named = words.some((one) => !own.includes(one));
  return { opens: opens && !state.unread, named: named && !state.unread };
}

async function marksOf(element: ElementHandle): Promise<Marks> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    return await element.evaluate(marksOnPage, kit);
  } finally {
    await kit.dispose();
  }
}

export const opensList = async (element: ElementHandle, role: string): Promise<boolean> =>
  role === "button" && (await marksOf(element)).opens;

/**
 * The words the read shows beside `ref`, a button that opens a list, up to the field or the list
 * before it, and those over its group that name an ID, as a field has both (elements.ts). Which
 * other buttons of the read open one is asked only here, as few acts need it.
 */
export async function wordsAtButton(
  tab: Page,
  seen: ReadonlyMap<string, Seen>,
  ref: string,
): Promise<Pick<Seen, "beside" | "under">> {
  const lists = new Map([[ref, false]]);
  const buttons = [...seen].flatMap(([each, { role }]) => (role === "button" ? [each] : []));
  for (let start = 0; start < buttons.length; start += BATCH) {
    const batch = buttons.slice(start, start + BATCH);
    const found = await Promise.all(batch.map((one) => withElement(tab, one, marksOf)));
    for (const [index, lookup] of found.entries()) {
      const one = batch[index];
      // The words before a button that is gone are read past it, so none goes unread.
      if (one !== undefined && !lookup.gone && lookup.value.opens)
        lists.set(one, lookup.value.named);
    }
  }
  const { beside, under } = withLists(seen, lists).get(ref) ?? {};
  return { ...(beside === undefined ? {} : { beside }), ...(under === undefined ? {} : { under }) };
}
