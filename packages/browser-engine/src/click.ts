import type { pickOptionElement } from "./combobox-page.ts";

type Choice = { readonly picked: ReturnType<typeof pickOptionElement>; readonly boxes: unknown };

// A click listener can turn the button into a submitter. A plain Event reaches listeners
// without MouseEvent's native activation or a pre-canceled event that widgets ignore.
export function dispatchClick(node: unknown, option: Choice | null): boolean {
  const ctor: unknown = Reflect.get(globalThis, "Element");
  const proto: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : null;
  const matches: unknown =
    proto && typeof proto === "object" ? Reflect.get(proto, "matches") : null;
  if (typeof matches !== "function") return false;
  const blocked =
    ':disabled, [aria-disabled="true" i], button:not([type="button" i]), input:not([type="button" i]), a, area, label';
  if (Reflect.apply(matches, node, [blocked]) !== false) return false;
  if (option) {
    const { picked, boxes } = option;
    if (typeof picked === "string" || picked.element !== node || !picked.valid(boxes)) return false;
  }
  const event = new Event("click", { bubbles: true, composed: true, cancelable: true });
  EventTarget.prototype.dispatchEvent.call(node, event);
  return true;
}

/**
 * Presses `node`, a button that sends its form, as the browser does, so the page's own check of
 * the form runs first. It reads each part from the browser, as a page can name a field "click".
 */
export function clickSubmitter(node: unknown): boolean {
  const parts = [
    ["Element", "matches"],
    ["HTMLElement", "click"],
  ];
  const [matches, click] = parts.map(([type = "", key = ""]): unknown => {
    const ctor: unknown = Reflect.get(globalThis, type);
    const proto: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : null;
    return proto && typeof proto === "object" ? Reflect.get(proto, key) : null;
  });
  if (typeof matches !== "function" || typeof click !== "function") return false;
  const sends =
    'button:not([type="button" i], [type="reset" i]), input:is([type="submit" i], [type="image" i])';
  const off = ':disabled, [aria-disabled="true" i]';
  if (Reflect.apply(matches, node, [sends]) !== true) return false;
  if (Reflect.apply(matches, node, [off]) !== false) return false;
  Reflect.apply(click, node, []);
  return true;
}

interface Submitter {
  readonly baseURI: string;
  readonly ownerDocument: { readonly URL: string } | null;
  readonly form?: object | null;
  readonly getAttribute?: (this: object, name: string) => string | null;
}

/** The address the form of `node` goes to, or nothing when `node` is in no form. */
export function submitsTo(node: Submitter): string | undefined {
  const { form, getAttribute } = node;
  if (!form || !getAttribute) return undefined;
  // The button's own reader, as a page can name a field of the form "getAttribute" or "action".
  const named = getAttribute.call(node, "formaction") ?? getAttribute.call(form, "action");
  if (named === null || named.trim() === "") return node.ownerDocument?.URL;
  return URL.parse(named, node.baseURI)?.href;
}
