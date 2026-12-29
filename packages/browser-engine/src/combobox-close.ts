// Closes a list the page draws and puts back what its field held (combobox.ts). A change here is
// the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { type Before, isConnected } from "./combobox-page.ts";
import { focusHeld, resolveCandidateBoxes, waitNodeSlice } from "./combobox-probe.ts";
import { type HeldOn, heldStep } from "./held-step.ts";
import { asAgent } from "./presses.ts";

// How long a list may show after the key that closes it, as one that fades does.
const FADES_MS = 600;
const POLL_MS = 40;

export interface CleanupState {
  readonly page: WebContents;
  readonly before: JSHandle<Before>;
  /** Whether the field said, before the agent came to it, that its list was open. */
  readonly stood: boolean;
  readonly filled: boolean;
  readonly previous: string;
  readonly timeout: number;
  readonly ended: AbortSignal;
  readonly stillAtWork: () => void;
  /** Set once the pick began, so a step that takes it back or closes its list is held too. */
  readonly held?: HeldOn;
}

/** How long a step waits for its element, and what stops it before it changes the page. */
export const waitOf = ({ timeout, ended }: Pick<CleanupState, "timeout" | "ended">) => ({
  timeout,
  signal: ended,
});

const stepOf = <A>({ held }: Pick<CleanupState, "held">, step: () => Promise<A>): Promise<A> =>
  held === undefined ? step() : heldStep(held, step);

export const saysOpen = async (element: ElementHandle): Promise<boolean> =>
  (await element.getAttribute("aria-expanded"))?.trim().toLowerCase() === "true";

/**
 * Whether the list of `element` is open now, as Escape would else reach the page around it. One the
 * guard cannot read counts by what the field says, unless it said so before the agent came.
 */
export async function listIsOpen(
  element: ElementHandle,
  { before, stood }: Pick<CleanupState, "before" | "stood">,
): Promise<boolean> {
  const boxes = await resolveCandidateBoxes(element, before);
  try {
    if (await boxes.evaluate((list) => list.length > 0)) return true;
  } finally {
    await boxes.dispose();
  }
  return !stood && (await saysOpen(element));
}

/** Presses Escape where the focus is, in the field or in its list, only while the list is open. */
async function closeList(element: ElementHandle, state: CleanupState): Promise<void> {
  const focused = await focusHeld(element, state.before);
  if (focused === null) return;
  try {
    if (!(await listIsOpen(element, state))) return;
    state.stillAtWork();
    const press = () => focused.press("Escape", waitOf(state));
    await stepOf(state, () => asAgent(state.page, press));
    // The next choice would take a list that still fades for an open one.
    const deadline = Date.now() + FADES_MS;
    while (Date.now() < deadline && (await listIsOpen(element, state))) {
      await waitNodeSlice(POLL_MS, state.ended);
      state.stillAtWork();
    }
  } finally {
    await focused.dispose();
  }
}

/** Puts back what the field held before the agent typed in it, and closes its list. */
export async function cleanupCombobox(
  element: ElementHandle,
  state: CleanupState,
): Promise<boolean> {
  // Restore before Escape because filtering may reopen the list.
  if (state.filled) {
    state.stillAtWork();
    try {
      if ((await isConnected(element)) && (await element.isEditable())) {
        state.stillAtWork();
        await stepOf(state, () => element.fill(state.previous, waitOf(state)));
      }
    } catch {
      state.stillAtWork();
    }
  }
  state.stillAtWork();
  try {
    await closeList(element, state);
  } catch {
    state.stillAtWork();
    return false;
  }
  if (!state.filled) return true;
  state.stillAtWork();
  return (await isConnected(element)) && (await element.inputValue()) === state.previous;
}
