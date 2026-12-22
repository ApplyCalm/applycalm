// Opens a list the page draws, by keys alone (combobox.ts). A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type CleanupState, listIsOpen } from "./combobox-close.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { heldChange } from "./held-step.ts";
import { asAgent } from "./presses.ts";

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

/**
 * Opens the list of `element`, which has the focus, and says when its last key was pressed. In a
 * closed list that takes no words, the arrow alone may pick the next option, as in a native one, and
 * Alt with it opens the list. The arrow alone comes second there, held as a pick is.
 */
export async function openByKey(element: ElementHandle, state: OpenState): Promise<number> {
  const press = (key: string) => () => element.press(key, { timeout: state.timeout });
  if (state.fillable) {
    await asAgent(state.page, press("ArrowDown"));
    return Date.now();
  }
  await asAgent(state.page, press("Alt+ArrowDown"));
  const pressed = Date.now();
  if (await opensSoon(element, state)) return pressed;
  state.stillAtWork();
  await heldChange(element, state, press("ArrowDown"));
  return Date.now();
}
