// Tells the label of a native list from any other label around an element. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

/** Whether each label around `node` is one of a <select>, and nothing around it takes a press. */
function listsLabelOnPage(node: unknown, { call, state }: Kit): boolean {
  const pressed =
    'button, a, area, summary, iframe, object, embed, [role~="button" i], [role~="link" i], [role~="checkbox" i], [role~="radio" i], [role~="switch" i]';
  const isHtml = (one: unknown, name: string) =>
    call("Element", "localName", one) === name &&
    call("Element", "namespaceURI", one) === "http://www.w3.org/1999/xhtml";
  const hostOf = (one: unknown): unknown => {
    const root = call("Node", "getRootNode", one);
    return call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
  };
  let found = false;
  let at = node;
  for (let steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000 || call("Element", "matches", at, pressed) !== false) return false;
    if (isHtml(at, "label")) {
      if (!isHtml(call("HTMLLabelElement", "control", at), "select")) return false;
      found = true;
    }
    at = call("Element", "assignedSlot", at) ?? call("Node", "parentElement", at) ?? hostOf(at);
  }
  return found && !state.unread;
}

/**
 * Whether `element` stands in the label of a native list and in no other. A press in a label
 * presses its control too, which only gives such a list the focus. A page that draws a list anew
 * leaves the native one in the label with it.
 */
export async function onListsLabel(element: ElementHandle): Promise<boolean> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    return await element.evaluate(listsLabelOnPage, kit);
  } finally {
    await kit.dispose();
  }
}
