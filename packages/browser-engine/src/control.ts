// What the guard reads of an element on the page, for an act and for a read that hides the person's
// values (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Seen } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";

/**
 * The parts of an element the engine reads on the page. The engine compiles without the page's
 * types, and the tests with them, so every node has the name this asks for.
 */
interface ControlNode {
  readonly nodeName: string;
  readonly form?: unknown;
  readonly closest?: (selectors: string) => unknown;
}

/**
 * What the guard reads of an element: the read's role, name and groups, and its tag, type,
 * autocomplete, placeholder and form.
 */
export async function controlOf(element: ElementHandle, seen: Seen): Promise<Control> {
  const { tag, inForm, listed } = await element.evaluate((node: ControlNode) => ({
    tag: node.nodeName,
    // The form a control belongs to, by its form attribute or the form around it.
    inForm: node.form !== undefined && node.form !== null,
    // A list it stands in now, as the page may move it into one after the read.
    listed: (node.closest?.("[role=listbox], [role=combobox], [role=option]") ?? null) !== null,
  }));
  const type = await element.getAttribute("type");
  const autocomplete = await element.getAttribute("autocomplete");
  const placeholder = await element.getAttribute("placeholder");
  return {
    ...seen,
    ...(listed ? { inList: true } : {}),
    tag,
    inForm,
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
  };
}
