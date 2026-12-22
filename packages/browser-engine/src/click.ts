import type { pickOptionElement } from "./combobox-page.ts";

type Choice = { readonly picked: ReturnType<typeof pickOptionElement>; readonly boxes: unknown };

// The actionability wait must never queue a real press. A page may change a button into a
// submitter during that wait or in a click handler. Cancel the browser's default activation
// before dispatch so only the listed control's listeners can handle the click.
export function dispatchClick(node: unknown, option: Choice | null): boolean {
  const ctor: unknown = Reflect.get(globalThis, "Element");
  const proto: unknown = typeof ctor === "function" ? Reflect.get(ctor, "prototype") : null;
  const matches: unknown =
    proto && typeof proto === "object" ? Reflect.get(proto, "matches") : null;
  const mouse: unknown = Reflect.get(globalThis, "MouseEvent");
  if (typeof matches !== "function" || typeof mouse !== "function") return false;
  const blocked =
    ':disabled, [aria-disabled="true" i], button:not([type="button" i]), input:not([type="button" i]), a, area, label';
  if (Reflect.apply(matches, node, [blocked]) !== false) return false;
  if (option) {
    const { picked, boxes } = option;
    if (typeof picked === "string" || picked.element !== node || !picked.valid(boxes)) return false;
  }
  const event: unknown = Reflect.construct(mouse, [
    "click",
    { bubbles: true, composed: true, cancelable: true },
  ]);
  if (!(event instanceof Event)) return false;
  event.preventDefault();
  if (!event.defaultPrevented) return false;
  EventTarget.prototype.dispatchEvent.call(node, event);
  return true;
}
