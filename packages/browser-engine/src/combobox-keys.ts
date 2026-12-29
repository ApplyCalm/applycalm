// Opens a list the page draws, by keys alone (combobox.ts). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type CleanupState, listIsOpen, waitOf } from "./combobox-close.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import type { Element as Control } from "./guard/act.ts";
import { focusChange, heldChange } from "./held-step.ts";
import { PRESSED, type WalkUp } from "./lists-label.ts";
import { asAgent } from "./presses.ts";
import { kitOnPage } from "./written.ts";

// How long a list may take to open after a key.
const OPENS_MS = 600;
const POLL_MS = 40;

type OpenState = WaitState &
  Pick<CleanupState, "before" | "stood" | "timeout"> & {
    readonly control: Control;
    readonly fillable: boolean;
  };

async function opensSoon(element: ElementHandle, state: OpenState): Promise<boolean> {
  const deadline = Date.now() + OPENS_MS;
  for (;;) {
    if (await listIsOpen(element, state)) return true;
    if (Date.now() >= deadline) return false;
    await waitNodeSlice(POLL_MS, state.ended);
    state.stillAtWork();
  }
}

/**
 * Whether `node` takes the space: it is still a combobox, a plain part of the page that takes no
 * text and says nothing of whether its list is open, inside nothing a key presses. With `send` it
 * gets the space in the same step. The event goes to `node` itself, never to what has the focus,
 * and the browser presses nothing for it, as it does for a key.
 */
function spaceOnPage(
  node: unknown,
  { kit: { call, state }, pressed, send }: WalkUp & { readonly send: boolean },
): boolean {
  const kind = call("Element", "localName", node);
  const plain =
    (kind === "div" || kind === "span") &&
    call("Element", "matches", node, '[role="combobox" i]') === true &&
    call("HTMLElement", "isContentEditable", node) === false &&
    call("Element", "hasAttribute", node, "aria-expanded") === false;
  if (!plain) return false;
  // The page hears the event on everything around the field, past a shadow root too.
  const hostOf = (one: unknown): unknown => {
    const root = call("Node", "getRootNode", one);
    return call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
  };
  let at = node;
  for (let steps = 0; at !== null && at !== undefined; steps += 1) {
    if (steps > 1000 || call("Element", "matches", at, pressed) !== false) return false;
    at = call("Element", "assignedSlot", at) ?? call("Node", "parentElement", at) ?? hostOf(at);
  }
  if (state.unread || !send) return !state.unread;
  const made: unknown = Reflect.get(globalThis, "KeyboardEvent");
  if (typeof made !== "function") return false;
  const space = { key: " ", code: "Space", keyCode: 32, which: 32 };
  const kept = { bubbles: true, composed: true, cancelable: true };
  for (const type of ["keydown", "keyup"])
    call(
      "EventTarget",
      "dispatchEvent",
      node,
      Reflect.construct(made, [type, { ...space, ...kept }]),
    );
  return true;
}

/**
 * Sends the space to the combobox `element` and says whether it did. A field that doesn't say
 * whether its list is open may take an arrow for a pick, with Alt too, as DropKick's does.
 */
async function sendSpace(element: ElementHandle, state: OpenState): Promise<boolean> {
  if (state.control.role !== "combobox") return false;
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const space = (send: boolean) => element.evaluate(spaceOnPage, { kit, pressed: PRESSED, send });
    // Asked first, as a hold that starts for nothing would catch what the next key asks for.
    if (!(await space(false))) return false;
    // The page may ask its site for the options now, so only what carries a whole form waits.
    return await focusChange(element, "", state, () => space(true));
  } finally {
    await kit.dispose();
  }
}

/**
 * Opens the list of `element`, which has the focus, and says when its last key was pressed. In a
 * closed list that takes no words, the arrow alone may pick the next option, as in a native one, and
 * Alt with it opens the list. The arrow alone comes last there, held as a pick is.
 */
export async function openByKey(element: ElementHandle, state: OpenState): Promise<number> {
  const press = (key: string) => () => element.press(key, waitOf(state));
  if (state.fillable) {
    await asAgent(state.page, press("ArrowDown"));
    return Date.now();
  }
  if (await sendSpace(element, state)) {
    const sent = Date.now();
    if (await opensSoon(element, state)) return sent;
    state.stillAtWork();
  }
  await asAgent(state.page, press("Alt+ArrowDown"));
  const pressed = Date.now();
  if (await opensSoon(element, state)) return pressed;
  state.stillAtWork();
  await heldChange(element, state, press("ArrowDown"));
  return Date.now();
}
