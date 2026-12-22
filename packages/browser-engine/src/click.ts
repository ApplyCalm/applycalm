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

interface Control {
  readonly form?: object | null;
  readonly getAttribute?: (this: object, name: string) => string | null;
}
interface Root {
  readonly querySelectorAll?: (selector: string) => Iterable<Control>;
}

/**
 * The names a form sent from the page of `node` can carry in its address: those of the fields a
 * person sees and, when the form of `node` goes by GET, of all it holds, as its hidden ones.
 */
export function fieldNames(node: Control & { readonly getRootNode: () => object }): string[] {
  const { form, getAttribute } = node;
  const root: Root = node.getRootNode();
  if (!getAttribute || !root.querySelectorAll) return [];
  // The button's own reader, as a page can name a field of the form "getAttribute" or "method".
  const by = (of: object, name: string) => getAttribute.call(of, name)?.toLowerCase();
  const method = form ? (by(node, "formmethod") ?? by(form, "method")) : "post";
  const seen = 'input:not([type="hidden" i]), select, textarea';
  const own = [...root.querySelectorAll("[name]")].filter((each) => form && each.form === form);
  const all = [
    ...root.querySelectorAll(seen),
    ...(method === "post" || method === "dialog" ? [] : own),
  ];
  return all.flatMap((each) => getAttribute.call(each, "name") || []);
}
