// Gives an element the focus, and says when the page takes it away again, as a notice does that
// keeps the keyboard until the person answers it (act.ts, combobox.ts). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { isFocused } from "./combobox-page.ts";

/** Hears whether the focus reaches `node`, though the page may move it on at once. */
function hearFocus(node: unknown): { reached: boolean; end: () => void } {
  const heard = { reached: false, end: (): void => undefined };
  if (!(node instanceof EventTarget)) return heard;
  const listener = () => {
    heard.reached = true;
  };
  EventTarget.prototype.addEventListener.call(node, "focus", listener, { capture: true });
  heard.end = () =>
    EventTarget.prototype.removeEventListener.call(node, "focus", listener, { capture: true });
  return heard;
}

/**
 * `held` when `element` has the focus, `taken` when the page moved it on, or `none`. It asks right
 * before the focus moves whether the tab is still the agent's, as the person may have taken it.
 */
export async function giveFocus(
  element: ElementHandle,
  stillAtWork: () => void,
): Promise<"held" | "taken" | "none"> {
  const heard = await element.evaluateHandle(hearFocus);
  try {
    stillAtWork();
    await element.focus();
    if (await isFocused(element)) return "held";
    return (await heard.evaluate(({ reached }) => reached)) ? "taken" : "none";
  } finally {
    // The page may have left by now, and its listener with it.
    await Promise.allSettled([heard.evaluate(({ end }) => end())]);
    await heard.dispose();
  }
}
