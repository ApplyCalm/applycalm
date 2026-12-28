// Goes to a box that is read-only, before the agent types in it (act.ts). Some pages keep one so until
// it has the focus, so that the browser fills nothing in by itself, and others for good, as a date box
// that only its calendar fills. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { listOpens, triedIn } from "./agent-press.ts";
import { agentUses } from "./box-owner.ts";
import type { WaitState } from "./combobox-probe.ts";
import { giveFocus } from "./focus.ts";
import { blur, focusChange, untilLeft } from "./held-step.ts";
import { postsRefused } from "./posts.ts";
import { agentActsOn } from "./presses.ts";
import { pressOver } from "./step.ts";

type Working = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

// How long a box may take to open once it has the focus.
const OPENS_MS = 1000;
const POLL_MS = 10;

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

/** What the agent types in the box, and whether the page draws a list for it. */
interface Typing {
  readonly text: string;
  readonly list: boolean;
}

/**
 * Gives `box` the focus as a person would, for `text`, and says what came of it. One that stays
 * read-only is left again. The wait for it is no part of a held step, as one that lasts drops what
 * it held (step.ts).
 */
export async function openBox(
  box: ElementHandle,
  { text, list }: Typing,
  working: Working,
): Promise<Opened> {
  const { page, ended } = working;
  const [tried, refused] = [triedIn(page), postsRefused(page)];
  const opens = async (stillAtWork: () => void): Promise<Opened> => {
    const at = { page, ended, stillAtWork };
    // An older send may still wait, so a new one is told by the count too.
    const sent = () => (!tried && triedIn(page)) || postsRefused(page) !== refused;
    // Each move ends once the page goes away, or the person's presses would pass for the agent's.
    const moves = <A>(move: (stillAtWork: () => void) => Promise<A>) =>
      focusChange(box, text, at, () => {
        agentUses(page);
        // What a list asks its site for as it opens is no save of the page's.
        if (list) listOpens(page);
        return untilLeft(at, move, "gone");
      });
    // The hold of the field left before ends first, as at the start of any act.
    await pressOver(page, at);
    const focus = await moves((asked) => giveFocus(box, asked));
    if (sent() || focus === "gone") return "answer_not_kept";
    if (focus === "none") return "ready";
    const shut = await staysShut(box, ended);
    stillAtWork();
    if (sent()) return "answer_not_kept";
    if (!shut) return "ready";
    if (focus === "taken") return "focus_taken";
    const blurred = await moves(() => blur(box));
    return sent() || blurred === "gone" ? "answer_not_kept" : "read_only";
  };
  // A page that goes away with its form answers nothing more until the person says what becomes of it.
  const came = await untilLeft<Opened, Opened>(working, opens, "answer_not_kept");
  // The move that made it go hears of that a moment later, and counts as the agent's until then.
  // No stop cuts this wait short, as the form that waits stops the act by itself.
  while (agentActsOn(page)) await setTimeout(POLL_MS);
  return came;
}
