// Whether the part of a form that the agent just pressed to open still says that it is closed
// (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { triedIn } from "./agent-press.ts";
import { isConnected } from "./combobox-page.ts";
import { inTime } from "./fields-shown.ts";
import { marksOf } from "./opens-list.ts";

// As long as an act waits for its element, since a busy computer may hold a page up for a second.
const READ_MS = 5000;

/** Whether `button` is on its page and says so. One its page left says nothing. */
async function saysClosed(button: ElementHandle): Promise<boolean> {
  try {
    // A page that draws its button anew as the part opens leaves the one pressed as it was. It may
    // do so as the marks are read, so whether that one still stands is asked last.
    return (await marksOf(button)).closed && (await isConnected(button));
  } catch (cause) {
    // One that still answers is on its page, so what it said could not be read.
    if (await button.evaluate(() => true).catch(() => false)) throw cause;
    return false;
  }
}

interface PressedOn {
  readonly page: object;
  /** Ends the act, as when the person takes the tab. */
  readonly stops: AbortSignal;
}

/**
 * Whether `button`, which the agent pressed in `page`, still says that its part is closed, as far as
 * the agent may know. Once `stops` ends the act, or the page tried to send for the press, the page is
 * the person's and is asked nothing. One that is leaving or busy may never answer.
 */
export async function staysClosed(
  button: ElementHandle,
  { page, stops }: PressedOn,
): Promise<boolean> {
  if (stops.aborted || triedIn(page)) return false;
  const { promise: stopped, resolve } = Promise.withResolvers<boolean>();
  const stop = () => resolve(false);
  stops.addEventListener("abort", stop, { once: true });
  try {
    return (await inTime(Promise.race([saysClosed(button), stopped]), READ_MS)) ?? false;
  } finally {
    stops.removeEventListener("abort", stop);
  }
}
