import type { pickOptionElement } from "./combobox-page.ts";

type Choice = { readonly picked: ReturnType<typeof pickOptionElement>; readonly boxes: unknown };

/** A way to press an option, by a click or by the mouse's button. */
export type Press = (node: unknown, option: Choice) => boolean;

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
 * Puts the mouse's button down and up on `node`, an option that heard a click and did nothing for
 * it, as select2 and Chosen pick by the button alone. No browser acts on a script's own button.
 */
export function dispatchButton(node: unknown, { picked, boxes }: Choice): boolean {
  if (typeof picked === "string" || picked.element !== node) return false;
  const mouse: unknown = Reflect.get(globalThis, "MouseEvent");
  // A mark the click changed on the option, as one that switches it off, is a sign of the click too.
  if (typeof mouse !== "function" || !picked.valid(boxes)) return false;
  const send = (type: string, buttons: number, at: unknown) => {
    const shared = { bubbles: true, composed: true, cancelable: true };
    const event: unknown = Reflect.construct(mouse, [type, { ...shared, button: 0, buttons }]);
    if (event instanceof Event && at instanceof EventTarget)
      EventTarget.prototype.dispatchEvent.call(at, event);
  };
  const page: unknown = picked.page();
  send("mousedown", 1, node);
  // An option that went or says something else hears no more, and its page still hears the end.
  send("mouseup", 0, picked.stands() ? node : page);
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
