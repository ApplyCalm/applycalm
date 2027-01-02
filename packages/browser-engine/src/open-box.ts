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
import { type Dated, type DayPicked, holdsDay, withCalendar, type Working } from "./calendar.ts";
import type { YearAndMonth } from "./calendar-title.ts";
import { allHeard, blur, focusChange, untilLeft } from "./held-step.ts";
import { postsRefused } from "./posts.ts";
import { agentActsOn } from "./presses.ts";
import { pressOver } from "./step.ts";

type AtWork = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };

// How long a box may take to open once it has the focus.
const OPENS_MS = 1000;
const POLL_MS = 10;

/**
 * `ready`: the box may be typed in, or can take no focus, which typing itself then tells of.
 * `picked`: the day asked for was picked in the calendar that opened with the box (calendar.ts).
 * `answer_not_kept`: the page sent something as the box was reached or left, which waits, or its
 * calendar gave the box another answer. A box that stays read-only gives the year its calendar shows
 * and the month it got to (calendar.ts), and one the guard stops once it is open what stopped it.
 */
export type Opened<R> =
  | "ready"
  | "picked"
  | "focus_taken"
  | "answer_not_kept"
  | {
      readonly refused: "read_only";
      readonly shownYear?: number;
      readonly reached?: YearAndMonth;
    }
  | { readonly stopped: R };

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

/** A way to ask whether `page` sent something from now on that waits for the person. */
export function sentSince(page: WebContents): () => boolean {
  const [tried, refused] = [triedIn(page), postsRefused(page)];
  // An older send may still wait, so a new one is told by the count too.
  return () => (!tried && triedIn(page)) || postsRefused(page) !== refused;
}

/** What the agent types in the box, and whether the page draws a list for it. */
interface Typing<R> extends Pick<Dated<R>, "text" | "judge"> {
  readonly list: boolean;
}

/**
 * Gives `box` the focus as a person would, for `text`, and says what came of it. One that stays
 * read-only is left again. The wait for it is no part of a held step, as one that lasts drops what
 * it held (step.ts).
 */
export async function openBox<R>(
  box: ElementHandle,
  { text, list, judge }: Typing<R>,
  working: AtWork,
): Promise<Opened<R>> {
  const { page, ended } = working;
  const sent = sentSince(page);
  const opens = async (
    stillAtWork: () => void,
    pick: (at: Working) => Promise<DayPicked<R>>,
  ): Promise<Opened<R>> => {
    const at = { page, ended, stillAtWork };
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
    // What the page still asks goes on in no hold of another kind, so it ends in its own: what the
    // focus led to before the first press, and what the presses led to before the box is left.
    await allHeard(page, at);
    if (sent()) return "answer_not_kept";
    const day = await pick({ ...at, sent });
    if (!sent()) await allHeard(page, at);
    // Once the page sent something, its form waits and nothing more moves.
    const stopped = typeof day === "object" && "stopped" in day;
    if (sent()) return day === "picked" || stopped ? day : "answer_not_kept";
    const blurred = await moves(() => blur(box));
    // A page may judge the day as its box is left, and take it out again.
    if (day === "picked" && blurred !== "gone")
      return (await holdsDay(box, text)) ? day : "answer_not_kept";
    if (stopped) return day;
    if (typeof day === "string" || sent() || blurred === "gone") return "answer_not_kept";
    return { refused: "read_only", ...day };
  };
  // A page that goes away with its form answers nothing more until the person says what becomes of it.
  const came = await untilLeft<Opened<R>, Opened<R>>(
    working,
    (asked) => withCalendar(box, { text, page, judge }, (pick) => opens(asked, pick)),
    "answer_not_kept",
  );
  // The move that made it go hears of that a moment later, and counts as the agent's until then.
  // No stop cuts this wait short, as the form that waits stops the act by itself.
  while (agentActsOn(page)) await setTimeout(POLL_MS);
  return came;
}
