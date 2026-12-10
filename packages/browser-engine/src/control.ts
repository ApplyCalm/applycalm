// What the guard reads of an element on the page, for an act and for a read that hides the person's
// values (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import type { Seen } from "./elements.ts";
import type { Element as Control } from "./guard/act.ts";

/**
 * The parts of an element the engine reads on the page. The engine compiles without the page's
 * types, and the tests with them, so every node has the name this asks for, and what only an
 * element has is optional.
 */
interface ControlNode {
  readonly nodeName: string;
  readonly form?: unknown;
  readonly isContentEditable?: boolean;
  /** A label's control, which a fill or a tick on the label goes to. */
  readonly control?: unknown;
  readonly matches?: (selectors: string) => boolean;
  readonly closest?: (selectors: string) => ControlNode | null;
}

/**
 * What the guard reads of an element: the read's role, name and groups, and its tag, type,
 * autocomplete, placeholder and form, and whether Playwright acts on another element for it.
 */
export async function controlOf(element: ElementHandle, seen: Seen): Promise<Control> {
  const { tag, inForm, actsElsewhere, listed } = await element.evaluate((node: ControlNode) => {
    // As Playwright's retarget for a fill, a choice or a tick: an element that is no control
    // itself passes the act to a button, a box or a radio around it, or to a label's control.
    const own =
      node.matches?.("input, textarea, select") === true || node.isContentEditable === true;
    const around = own
      ? node
      : (node.closest?.("button, [role=button], [role=checkbox], [role=radio]") ?? node);
    const named =
      around.isContentEditable === true ||
      around.matches?.(
        "a, input, textarea, button, select, option, optgroup, [role=link], [role=button], [role=checkbox], [role=radio]",
      ) === true;
    const control = named ? undefined : around.closest?.("label")?.control;
    const target = control === undefined || control === null ? around : control;
    return {
      tag: node.nodeName,
      // The form a control belongs to, by its form attribute or the form around it.
      inForm: node.form !== undefined && node.form !== null,
      actsElsewhere: target !== node,
      // A list it stands in now, as the page may move it into one after the read.
      listed: (node.closest?.("[role=listbox], [role=combobox], [role=option]") ?? null) !== null,
    };
  });
  const type = await element.getAttribute("type");
  const autocomplete = await element.getAttribute("autocomplete");
  const placeholder = await element.getAttribute("placeholder");
  return {
    ...seen,
    ...(listed ? { inList: true } : {}),
    tag,
    inForm,
    actsElsewhere,
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
  };
}
