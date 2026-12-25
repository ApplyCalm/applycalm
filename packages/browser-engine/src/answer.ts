// Presses a button that answers a question, such as Yes or No, and sees that the page shows the
// answer. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { agentPressed, pressSettled } from "./agent-press.ts";
import { agentUses } from "./box-owner.ts";
import { dispatchClick } from "./click.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import type { Seen } from "./elements.ts";
import type { Element } from "./guard/act.ts";
import { aroundOf } from "./question.ts";
import { answeredBeside } from "./held-step.ts";
import { reachedFrom } from "./reach.ts";
import { personsNow, pressEnded, withNoDialog } from "./step.ts";

// How long the page may take to show an answer, as one that saves it to its site first does.
const KEEP_MS = 3000;
const POLL_MS = 50;
// A request reaches the hold a moment after the press, and the agent's next act ends the hold.
const HEARD_MS = 250;

/** The attribute by which a button of `role` says that it is on or off. */
const answerAttribute = (role: string) => (role === "button" ? "aria-pressed" : "aria-checked");
const ANSWER_ROLES = new Set(["button", "checkbox", "radio", "switch"]);

/**
 * Whether `element` shows an answer, with the words of its question, or that they are unread. Any
 * button may say that it is on or off, as one that saves a job does, so a plain one must stand
 * under a question beside another answer. The role of a radio button, a box or a switch says so.
 */
export async function answerOf(
  element: ElementHandle,
  seen: Seen,
): Promise<Pick<Element, "showsAnswer" | "beside" | "written">> {
  const { role } = seen;
  if (!ANSWER_ROLES.has(role)) return { showsAnswer: false };
  const state = await element.getAttribute(answerAttribute(role));
  if (state !== "true" && state !== "false") return { showsAnswer: false };
  const around = await aroundOf(element, seen);
  // Only the person answers a question the guard cannot read.
  if (around === "unread") return { showsAnswer: false, written: "unread" };
  const { words, asks, paired } = around;
  if (role === "button" && !(paired && asks)) return { showsAnswer: false };
  // A box says itself what it is for. A choice of several with no question may ask anything.
  if (role === "radio" && !asks) return { showsAnswer: false, written: "unread" };
  return { showsAnswer: true, ...(words === "" ? {} : { beside: words }) };
}

type Pressing = Pick<WaitState, "ended" | "stillAtWork"> & { readonly page: WebContents };
type Pressed = { readonly acted: true } | { readonly refused: "answer_not_kept" };

/** Presses the answer `element` as `pressOnce` does, with no file dialog able to open for it. */
export const pressAnswer = (
  element: ElementHandle,
  role: string,
  checked: boolean,
  state: Pressing,
): Promise<Pressed> => withNoDialog(element, () => pressOnce(element, role, checked, state));

/**
 * Presses `element` once unless it already shows `checked`, since a second press can clear the
 * answer. The press is a plain event, so the browser itself sends no form for it, and what a script
 * of the page sends is held unless the page saved to that address by itself before.
 */
async function pressOnce(
  element: ElementHandle,
  role: string,
  checked: boolean,
  state: Pressing,
): Promise<Pressed> {
  const shows = async () => (await element.getAttribute(answerAttribute(role))) === String(checked);
  if (await shows()) return { acted: true };
  state.stillAtWork();
  agentUses(state.page);
  // Reading the form runs in the page, which can send as it is read, so the hold starts before.
  agentPressed(state.page, Date.now(), { answers: true }, reachedFrom(state.page));
  const answered = await answeredBeside(state.page, element);
  state.stillAtWork();
  agentPressed(state.page, Date.now(), { answers: true, answered }, reachedFrom(state.page));
  if (!(await pressEnded(state.page, element.evaluate(dispatchClick, null))))
    return { refused: "answer_not_kept" };
  // The press may take the page away, and the button with it, so no answer shows any more.
  const showsStill = () => shows().catch(() => "gone" as const);
  const deadline = Date.now() + KEEP_MS;
  for (let now = await showsStill(); now !== true; now = await showsStill()) {
    if (now === "gone" || Date.now() >= deadline || personsNow(state))
      return { refused: "answer_not_kept" };
    await waitNodeSlice(POLL_MS, state.ended);
  }
  while (Date.now() < deadline && !pressSettled(state.page, Date.now(), HEARD_MS)) {
    if (personsNow(state)) break;
    await waitNodeSlice(POLL_MS, state.ended);
  }
  return { acted: true };
}
