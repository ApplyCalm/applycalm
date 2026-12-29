// Tells the label of a native list from any other label around an element. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

/** What a press goes to, or a key, from any part inside it. */
export const PRESSED =
  'button, a, area, summary, iframe, object, embed, [role~="button" i], [role~="link" i], [role~="checkbox" i], [role~="radio" i], [role~="switch" i]';

/** What a walk up from a part of the page is told: its readings, and what a press goes to. */
export interface WalkUp {
  readonly kit: Kit;
  readonly pressed: string;
}

// What a label may hold beside its list, whose answers the guard would not know of.
const FIELDS = 'select, textarea, input:not([type="hidden" i])';

/**
 * The one <select> of every label around `node`, or null with none, when a press reaches more or
 * when such a label holds another field too.
 */
function listOnLabelOf(
  node: unknown,
  { kit: { call, listOf, state }, pressed, fields }: WalkUp & { readonly fields: string },
): unknown {
  const isHtml = (one: unknown, name: string) =>
    call("Element", "localName", one) === name &&
    call("Element", "namespaceURI", one) === "http://www.w3.org/1999/xhtml";
  const hostOf = (one: unknown): unknown => {
    const root = call("Node", "getRootNode", one);
    return call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
  };
  let list: unknown = null;
  let at = node;
  for (let steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000 || call("Element", "matches", at, pressed) !== false) return null;
    if (isHtml(at, "label")) {
      const control = call("HTMLLabelElement", "control", at);
      if (!isHtml(control, "select") || (list !== null && list !== control)) return null;
      list = control;
      const inside = listOf(call("Element", "querySelectorAll", at, fields));
      if (inside.some((field) => field !== list && field !== node)) return null;
    }
    at = call("Element", "assignedSlot", at) ?? call("Node", "parentElement", at) ?? hostOf(at);
  }
  return state.unread ? null : list;
}

/**
 * The native list in whose label `element` stands, when it stands in no other label. A page that
 * draws a list anew leaves the native one in the label with it. The caller disposes of it.
 */
export async function listOnLabel(element: ElementHandle): Promise<ElementHandle | null> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const found = await element.evaluateHandle(listOnLabelOf, {
      kit,
      pressed: PRESSED,
      fields: FIELDS,
    });
    const list = found.asElement();
    if (list === null) await found.dispose();
    return list;
  } finally {
    await kit.dispose();
  }
}

/** Whether `option` stands in the label of the native list on whose label `field` stands. */
export async function onSameLabel(option: ElementHandle, field: ElementHandle): Promise<boolean> {
  const own = await listOnLabel(option);
  if (own === null) return false;
  const its = await listOnLabel(field);
  try {
    return its !== null && (await own.evaluate((list, other) => list === other, its));
  } finally {
    await Promise.all([own.dispose(), its?.dispose()]);
  }
}
