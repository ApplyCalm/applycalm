// Opens a list the page draws, by keys alone (combobox.ts). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type CleanupState, listIsOpen, waitOf } from "./combobox-close.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { heldChange } from "./held-step.ts";
import { asAgent } from "./presses.ts";
import { type Kit, kitOnPage } from "./written.ts";

// How long a list may take to open after a key.
const OPENS_MS = 600;
const POLL_MS = 40;

type OpenState = WaitState &
  Pick<CleanupState, "before" | "stood" | "timeout"> & { readonly fillable: boolean };

async function opensSoon(element: ElementHandle, state: OpenState): Promise<boolean> {
  const deadline = Date.now() + OPENS_MS;
  for (;;) {
    if (await listIsOpen(element, state)) return true;
    if (Date.now() >= deadline) return false;
    await waitNodeSlice(POLL_MS, state.ended);
    state.stillAtWork();
  }
}

/** Whether `node` is a plain part of the page that takes no text and says nothing of a list. */
function saysNothing(node: unknown, { call, state }: Kit): boolean {
  const kind = call("Element", "localName", node);
  return (
    (kind === "div" || kind === "span") &&
    call("HTMLElement", "isContentEditable", node) === false &&
    call("Element", "hasAttribute", node, "aria-expanded") === false &&
    !state.unread
  );
}

/**
 * Whether the space comes first for `element`. A field that doesn't say whether its list is open may
 * take an arrow for a pick, with Alt too, as DropKick's does. The space would press a button or a
 * link and stay in a field that takes text, so only a plain part of the page gets it.
 */
async function opensBySpace(element: ElementHandle): Promise<boolean> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    return await element.evaluate(saysNothing, kit);
  } finally {
    await kit.dispose();
  }
}

/**
 * Opens the list of `element`, which has the focus, and says when its last key was pressed. In a
 * closed list that takes no words, the arrow alone may pick the next option, as in a native one, and
 * Alt with it opens the list. The arrow alone comes last there. It and the space are held as a pick
 * is.
 */
export async function openByKey(element: ElementHandle, state: OpenState): Promise<number> {
  const press = (key: string) => () => element.press(key, waitOf(state));
  if (state.fillable) {
    await asAgent(state.page, press("ArrowDown"));
    return Date.now();
  }
  if (await opensBySpace(element)) {
    state.stillAtWork();
    await heldChange(element, state, press("Space"));
    const spaced = Date.now();
    if (await opensSoon(element, state)) return spaced;
    state.stillAtWork();
  }
  await asAgent(state.page, press("Alt+ArrowDown"));
  const pressed = Date.now();
  if (await opensSoon(element, state)) return pressed;
  state.stillAtWork();
  await heldChange(element, state, press("ArrowDown"));
  return Date.now();
}
