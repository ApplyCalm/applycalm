// Whether a form has every answer it requires, read before the agent types one in it: a page may
// then send the whole form by itself (ARCHITECTURE §4.4, layer 3). A change here is the owner's to
// read line by line (rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

const readWhole = Schema.decodeUnknownSync(Schema.Boolean);

/**
 * Whether the form around `node` marks fields as required, and each of them but `node` has its
 * answer. A field in no form counts with the others of its page that are in none.
 */
function wholeOnPage(node: unknown, kit: Kit): boolean {
  const { call, listOf, state } = kit;
  const kinds = new Map([
    ["input", "HTMLInputElement"],
    ["select", "HTMLSelectElement"],
    ["textarea", "HTMLTextAreaElement"],
  ]);
  const kindOf = (one: unknown) => kinds.get(String(call("Element", "localName", one)));
  const own = kindOf(node);
  const form =
    (own === undefined ? null : call(own, "form", node)) ??
    call("Element", "closest", node, "form");
  const inForm = (): unknown[] => listOf(call("HTMLFormElement", "elements", form));
  const alone = (root: unknown, kind: "Document" | "DocumentFragment"): unknown[] => {
    const all = listOf(call(kind, "querySelectorAll", root, "*"));
    const shadows = all.flatMap((each) => call("Element", "shadowRoot", each) ?? []);
    return [...all, ...shadows.flatMap((each) => alone(each, "DocumentFragment"))];
  };
  const fields =
    (form ?? null) === null ? alone(call("Node", "ownerDocument", node), "Document") : inForm();
  let marked = false;
  for (const field of fields) {
    const kind = kindOf(field);
    if (kind === undefined) continue;
    if ((form ?? null) === null && (call(kind, "form", field) ?? null) !== null) continue;
    // A list drawn over a text box keeps its answer elsewhere, so its empty box tells nothing.
    const said =
      call("Element", "getAttribute", field, "aria-required") === "true" &&
      call("Element", "getAttribute", field, "role") !== "combobox";
    const needs = call(kind, "required", field) === true;
    if (!said && !needs) continue;
    marked = true;
    if (field === node) continue;
    // What the browser asks for covers a file, a tick and a choice among several.
    const asks = needs && call(kind, "willValidate", field) === true;
    const missing = call("ValidityState", "valueMissing", call(kind, "validity", field)) === true;
    if (asks ? missing : said && call(kind, "value", field) === "") return state.unread;
  }
  // A page that keeps this from being read may hide a form that is whole.
  return marked || state.unread;
}

/** Whether the form of `field` has all it requires once the agent has typed in `field`. */
export async function wholeOnce(field: ElementHandle): Promise<boolean> {
  const kit = await field.evaluateHandle(kitOnPage);
  try {
    return readWhole(await field.evaluate(wholeOnPage, kit));
  } finally {
    await kit.dispose();
  }
}
