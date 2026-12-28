// Goes to a box that is read-only, before the agent types in it (act.ts). Some pages keep one so until
// it has the focus, so that the browser fills nothing in by itself, and others for good, as a date box
// that only its calendar fills. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { triedIn } from "./agent-press.ts";
import type { WaitState } from "./combobox-probe.ts";
import { giveFocus } from "./focus.ts";
import { blur, focusChange, untilLeft } from "./held-step.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

// How long a box may take to open once it has the focus.
const OPENS_MS = 1000;

/**
 * `ready`: the box may be typed in, or can take no focus, which typing itself then tells of.
 * `answer_not_kept`: the page sent something as the box was reached or left, which waits.
 */
export type Opened = "ready" | "read_only" | "focus_taken" | "answer_not_kept";

/** Whether `box` is read-only now. One that is switched off is not, as no focus opens it. */
export const readOnly = async (box: ElementHandle): Promise<boolean> =>
  (await box.isEnabled()) && !(await box.isEditable());

/** Waits until `box` is open, once it has the focus, and gives whether it stays read-only. */
async function staysShut(box: ElementHandle, ended: AbortSignal): Promise<boolean> {
  const wait = { timeout: OPENS_MS, signal: ended };
  // Why the wait ended does not matter, as the box is read again after it.
  await Promise.allSettled([box.waitForElementState("editable", wait)]);
  return readOnly(box);
}

/**
 * Gives `box` the focus as a person would, for `text`, and says what came of it. One that stays
 * read-only is left again. The wait for it is no part of a held step, as one that lasts drops what
 * it held (step.ts).
 */
export async function openBox(box: ElementHandle, text: string, working: Working): Promise<Opened> {
  const { page, ended } = working;
  const tried = triedIn(page);
  const opens = async (stillAtWork: () => void): Promise<Opened> => {
    const at = { page, ended, stillAtWork };
    const sent = () => !tried && triedIn(page);
    const focus = await focusChange(box, text, at, () => giveFocus(box, stillAtWork));
    if (sent()) return "answer_not_kept";
    if (focus === "none") return "ready";
    const shut = await staysShut(box, ended);
    stillAtWork();
    if (sent()) return "answer_not_kept";
    if (!shut) return "ready";
    if (focus === "taken") return "focus_taken";
    await focusChange(box, text, at, () => blur(box));
    return sent() ? "answer_not_kept" : "read_only";
  };
  // A page that goes away with its form answers nothing more until the person says what becomes of it.
  return untilLeft(working, opens, "answer_not_kept");
}
