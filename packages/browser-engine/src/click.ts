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
