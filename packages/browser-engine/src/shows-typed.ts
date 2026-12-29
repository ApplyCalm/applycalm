// Whether a box shows what the agent typed in it, as many pages write an amount or a phone number
// their own way (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import type { ElementHandle } from "playwright-core";
import { isConnected } from "./combobox-page.ts";
import { alike } from "./fields.ts";
import { inTime } from "./fields-shown.ts";

// As long as an act waits for its element, since a busy computer may hold a page up for a second.
const READ_MS = 5000;

const plain = (text: string): string => alike(text).trim();
// A box that can't be read may show anything, so the agent is told to look.
const unread = (): boolean => false;

/** Whether `box` holds `text` and is still on its page after that was read, as a page may swap it. */
const holds = async (box: ElementHandle, text: string): Promise<boolean> =>
  plain(await box.inputValue()) === plain(text) && (await isConnected(box));

/**
 * Whether `box` shows `text` as far as the agent may know: once `stops` ends the act, as when the
 * person takes the tab, the box is theirs, and nothing is told of it. What it shows never leaves here.
 */
export async function showsTyped(
  box: ElementHandle,
  text: string,
  stops: AbortSignal,
): Promise<boolean> {
  if (stops.aborted) return true;
  const { promise: stopped, resolve } = Promise.withResolvers<boolean>();
  const stop = () => resolve(true);
  stops.addEventListener("abort", stop, { once: true });
  try {
    // A page that is leaving may never answer.
    const read = Promise.race([holds(box, text).catch(unread), stopped]);
    return (await inTime(read, READ_MS)) ?? false;
  } finally {
    stops.removeEventListener("abort", stop);
  }
}
