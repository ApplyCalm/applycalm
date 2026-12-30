// Whether a box shows what the agent typed in it, as many pages write an amount or a phone number
// their own way (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { isConnected } from "./combobox-page.ts";
import { alike } from "./fields.ts";
import { inTime } from "./fields-shown.ts";
import { framesOf } from "./frames.ts";
import { loadHeld } from "./held.ts";

/** What a text is read back from. Another box says what it shows to the next read alone. */
export const READ_BACK: ReadonlySet<string> = new Set(["input", "textarea"]);
// As long as an act waits for its element, since a busy computer may hold a page up for a second.
const READ_MS = 5000;
const POLL_MS = 50;

const plain = (text: string): string => alike(text).trim();
// A box that can't be read may show anything, so the agent is told to look.
const unread = (): boolean => false;

/** Whether `box` holds `text` and is still on its page after that was read, as a page may swap it. */
const holds = async (box: ElementHandle, text: string): Promise<boolean> =>
  plain(await box.inputValue()) === plain(text) && (await isConnected(box));

// Which box of its document has the focus, and what it holds. Typing gives a box the focus.
const FOCUSED = `(() => {
  const at = document.activeElement;
  const place = [...document.querySelectorAll("input, textarea")].indexOf(at);
  return { page: document.URL, place, text: String(at?.value) };
})()`;
const readFocused = Schema.decodeUnknownSync(
  Schema.Struct({ page: Schema.String, place: Schema.Int, text: Schema.String }),
);

/** Which box of which document one is. */
export interface BoxPlace {
  readonly page: string;
  readonly place: number;
}

/** Where `box` is, or nothing when that can't be told, as inside a shadow root. */
export async function placeOf(box: ElementHandle): Promise<BoxPlace | undefined> {
  const read = box.evaluate((node) => {
    const { ownerDocument: at } = node;
    const boxes: unknown[] = [...(at?.querySelectorAll("input, textarea") ?? [])];
    return { page: at?.URL ?? "", place: boxes.indexOf(node) };
  });
  const found = await inTime(
    read.catch(() => undefined),
    READ_MS,
  );
  return found === undefined || found.place < 0 ? undefined : found;
}

/**
 * Whether the box at `was` holds `text`. While a load waits for the person's Send it, Chromium
 * answers nothing about the box itself, and the page's own frames do. Fails when the focus is on
 * another box by then, as nothing is known of this one.
 */
async function holdsWhileHeld({ page, was }: TypedOn, text: string): Promise<boolean> {
  if (was === undefined) throw new Error("Unknown box");
  const reads = framesOf(page).map(async (frame) => {
    const at = readFocused(await frame.executeJavaScript(FOCUSED));
    if (at.page !== was.page || at.place !== was.place) throw new Error("Another box");
    return plain(at.text) === plain(text);
  });
  // Another frame may never answer, so the first that has the box is enough.
  return Promise.any(reads);
}

interface TypedOn {
  readonly page: WebContents;
  /** Where the box was before the agent typed in it. */
  readonly was: BoxPlace | undefined;
  /** Ends the act, as when the person takes the tab. */
  readonly stops: AbortSignal;
}

/**
 * Whether `box` shows `text` as far as the agent may know: once `stops` ends the act, the box is the
 * person's, and nothing is told of it. What it shows never leaves here.
 */
export async function showsTyped(box: ElementHandle, text: string, on: TypedOn): Promise<boolean> {
  const { page, stops } = on;
  if (stops.aborted) return true;
  const { promise: stopped, resolve } = Promise.withResolvers<boolean>();
  const stop = () => resolve(true);
  stops.addEventListener("abort", stop, { once: true });
  const over = new AbortController();
  const read = holds(box, text).catch(unread);
  // The form the page sends as it hears the text may start to wait while the box is read. A box that
  // answers by itself answers first, and what the focus can't tell is left to it.
  const whileHeld = async (): Promise<boolean> => {
    do await setTimeout(POLL_MS, undefined, { signal: over.signal });
    while (!loadHeld(page, 0));
    return holdsWhileHeld(on, text);
  };
  try {
    // A page that is leaving may never answer.
    const shown = Promise.race([read, whileHeld().catch(() => read), stopped]);
    return (await inTime(shown, READ_MS)) ?? false;
  } finally {
    over.abort();
    stops.removeEventListener("abort", stop);
  }
}
