// Reads, before the agent presses a button, what a form sent for the press can carry in its address
// (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import type { PressedForm } from "./agent-press.ts";
import { type Kit, kitOnPage } from "./written.ts";

const Read = Schema.Struct({
  names: Schema.Array(Schema.String),
  /** Where the browser takes the form, as the page wrote it, and what it is written from. */
  to: Schema.optionalKey(Schema.Tuple([Schema.String, Schema.String])),
  /** Whether the page kept a part of it from being read. */
  unread: Schema.Boolean,
});

const readForm = Schema.decodeUnknownSync(Read);

/**
 * The names of the fields a person sees, in open shadow roots too, and of all that the form of
 * `node` holds when it goes by GET, with where the browser takes that form when it `sends` it.
 */
function formOnPage(node: unknown, { kit, sends }: { kit: Kit; sends: boolean }): unknown {
  const { call, listOf, state } = kit;
  const said = (of: unknown, name: string): string | undefined => {
    const value = call("Element", "getAttribute", of, name);
    return typeof value === "string" ? value : undefined;
  };
  const seen = (root: unknown, kind: "Document" | "DocumentFragment"): unknown[] => {
    const find = (selector: string) => listOf(call(kind, "querySelectorAll", root, selector));
    const roots = find("*").flatMap((each) => call("Element", "shadowRoot", each) ?? []);
    const fields = find('input:not([type="hidden" i]), select, textarea');
    return [...fields, ...roots.flatMap((each) => seen(each, "DocumentFragment"))];
  };
  const page = call("Node", "ownerDocument", node);
  const tag = call("Element", "localName", node);
  const kind = { input: "HTMLInputElement", button: "HTMLButtonElement" }[String(tag)];
  const form = kind === undefined ? null : call(kind, "form", node);
  const method = (said(node, "formmethod") ?? said(form, "method") ?? "get").toLowerCase();
  const named = (of: unknown[]) => of.flatMap((each) => said(each, "name") || []);
  const names = named(seen(page, "Document"));
  if ((form ?? null) === null || method === "post" || method === "dialog")
    return { names, unread: state.unread };
  names.push(...named(listOf(call("HTMLFormElement", "elements", form))));
  // A button that is a picture sends where on it the press came.
  const own = said(node, "name") ?? "";
  if (said(node, "type")?.toLowerCase() === "image")
    names.push(...["x", "y"].map((one) => (own === "" ? one : `${own}.${one}`)));
  const action = said(node, "formaction") ?? said(form, "action") ?? "";
  const to = action.trim() === "" ? call("Document", "URL", page) : action;
  const from = call("Node", "baseURI", node);
  return { names, ...(sends ? { to: [to, from] } : {}), unread: state.unread };
}

/**
 * What a form sent for a press of `element` can carry in its address, or null when the page keeps
 * that from being read. `sends` tells whether the press makes the browser itself send the form.
 */
export async function formOf(element: ElementHandle, sends: boolean): Promise<PressedForm | null> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const { names, to, unread } = readForm(await element.evaluate(formOnPage, { kit, sends }));
    if (unread) return null;
    if (to === undefined) return { names };
    const address = URL.parse(...to)?.href;
    return address === undefined ? null : { names, to: address };
  } finally {
    await kit.dispose();
  }
}
