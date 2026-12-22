// Presses a button that answers a question, such as Yes or No, and sees that the page shows the
// answer. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { dispatchClick } from "./click.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";

// How long the page may take to show an answer, as one that saves it to its site first does.
const KEEP_MS = 3000;
const POLL_MS = 50;

/** The attribute by which a button of `role` says that it is on or off. */
export const answerAttribute = (role: string) =>
  role === "button" ? "aria-pressed" : "aria-checked";

/**
 * Presses `element` once unless it already shows `checked`, since a second press can clear the
 * answer. The press is a plain event, so the browser itself sends no form for it.
 */
export async function pressAnswer(
  element: ElementHandle,
  role: string,
  checked: boolean,
  state: Pick<WaitState, "ended" | "stillAtWork">,
): Promise<{ readonly acted: true } | { readonly refused: "answer_not_kept" }> {
  const shows = async () => (await element.getAttribute(answerAttribute(role))) === String(checked);
  if (await shows()) return { acted: true };
  state.stillAtWork();
  if (!(await element.evaluate(dispatchClick, null))) return { refused: "answer_not_kept" };
  const deadline = Date.now() + KEEP_MS;
  while (!(await shows())) {
    if (Date.now() >= deadline) return { refused: "answer_not_kept" };
    state.stillAtWork();
    await waitNodeSlice(POLL_MS, state.ended);
    state.stillAtWork();
  }
  return { acted: true };
}
