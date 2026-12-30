// Whether a box shows what the agent typed in it, as many pages write an amount or a phone number
// their own way (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { isConnected } from "./combobox-page.ts";
import { alike } from "./fields.ts";
import { inTime } from "./fields-shown.ts";
import { framesOf } from "./frames.ts";
import { loadHeld } from "./held.ts";

// As long as an act waits for its element, since a busy computer may hold a page up for a second.
const READ_MS = 5000;
const POLL_MS = 50;

const plain = (text: string): string => alike(text).trim();
// A box that can't be read may show anything, so the agent is told to look.
const unread = (): boolean => false;

/** Whether `box` holds `text` and is still on its page after that was read, as a page may swap it. */
const holds = async (box: ElementHandle, text: string): Promise<boolean> =>
  plain(await box.inputValue()) === plain(text) && (await isConnected(box));

// What the box with the focus holds. Typing gives a box the focus.
const FOCUSED = `(() => {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at?.value;
})()`;

/**
 * Whether the box with the focus in a frame of `page` holds `text`. While a load waits for the
 * person's Send it, Chromium answers nothing about `box` itself, and the page's own frames do.
 */
async function holdsWhileHeld(page: WebContents, text: string): Promise<boolean> {
  const values = framesOf(page).map((frame): Promise<unknown> => frame.executeJavaScript(FOCUSED));
  const read = await Promise.allSettled(values);
  return read.some(
    (each) =>
      each.status === "fulfilled" &&
      typeof each.value === "string" &&
      plain(each.value) === plain(text),
  );
}

interface TypedOn {
  readonly page: WebContents;
  /** Ends the act, as when the person takes the tab. */
  readonly stops: AbortSignal;
}

/**
 * Whether `box` shows `text` as far as the agent may know: once `stops` ends the act, the box is the
 * person's, and nothing is told of it. What it shows never leaves here.
 */
export async function showsTyped(
  box: ElementHandle,
  text: string,
  { page, stops }: TypedOn,
): Promise<boolean> {
  if (stops.aborted) return true;
  const { promise: stopped, resolve } = Promise.withResolvers<boolean>();
  const stop = () => resolve(true);
  stops.addEventListener("abort", stop, { once: true });
  const over = new AbortController();
  // The form the page sends as it hears the text may start to wait while the box is read.
  const whileHeld = async (): Promise<boolean> => {
    while (!loadHeld(page, 0)) await setTimeout(POLL_MS, undefined, { signal: over.signal });
    return holdsWhileHeld(page, text);
  };
  try {
    // A page that is leaving may never answer.
    const read = [holds(box, text), whileHeld()].map((each) => each.catch(unread));
    return (await inTime(Promise.race([...read, stopped]), READ_MS)) ?? false;
  } finally {
    over.abort();
    stops.removeEventListener("abort", stop);
  }
}
