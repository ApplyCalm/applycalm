// Types in a box, or tells that it takes no typing (act.ts). Some pages keep one read-only until it has
// the focus, so that the browser fills nothing in by itself, and others for good, as one that only a
// calendar fills. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import type { WaitState } from "./combobox-probe.ts";
import { agentUses } from "./box-owner.ts";
import { giveFocus } from "./focus.ts";
import { blur, leftChange, typedChange } from "./held-step.ts";
import { asAgent } from "./presses.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

// How long a box may take to open once it has the focus, or once its page is done with it.
const OPENS_MS = 1000;

/** Whether `box` is read-only now. One that is switched off is not, as no focus opens it. */
const readOnly = async (box: ElementHandle): Promise<boolean> =>
  (await box.isEnabled()) && !(await box.isEditable());

/** Goes to `box` as a person would, and gives whether it stays read-only. It is then left again. */
async function staysShut(box: ElementHandle, { ended, stillAtWork }: Working): Promise<boolean> {
  await giveFocus(box, stillAtWork);
  const wait = { timeout: OPENS_MS, signal: ended };
  // Why the wait ended does not matter, as the box is read again after it.
  await Promise.allSettled([box.waitForElementState("editable", wait)]);
  stillAtWork();
  if (!(await readOnly(box))) return false;
  await blur(box);
  return true;
}

/**
 * Whether `box` takes no typing, also once it has the focus. What the page sends as the focus leaves
 * the field typed in last waits, as for a key (held-step.ts).
 */
async function takesNoTyping(box: ElementHandle, working: Working): Promise<boolean> {
  if (!(await readOnly(box))) return false;
  return leftChange(working, () => asAgent(working.page, () => staysShut(box, working)), box);
}

/**
 * Puts `text` in `box`, in place of all it holds and with no key pressed, once it is ready within
 * `timeout`. Gives whether it did, as nothing is typed in a box that stays read-only.
 */
export async function typeIn(
  box: ElementHandle,
  text: string,
  { timeout, ...working }: Working & { readonly timeout: number },
): Promise<boolean> {
  if (await takesNoTyping(box, working)) return false;
  await typedChange(box, text, working, async () => {
    await box.fill(text, { timeout, signal: working.ended });
    agentUses(working.page);
  });
  return true;
}
