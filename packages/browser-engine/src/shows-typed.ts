// Whether a box shows what the agent typed in it, as many pages write an amount or a phone number
// their own way (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { setTimeout } from "node:timers/promises";
import type { ElementHandle } from "playwright-core";
import { isConnected } from "./combobox-page.ts";
import { alike } from "./fields.ts";

// Playwright gives this read no time limit of its own, and a page that is leaving answers none.
const READ_MS = 1000;
const plain = (text: string): string => alike(text).trim();
// A box that can't be read may show anything, so the agent is told to look.
const unread = (): boolean => false;

/** Whether `box` still stands on its page and shows `text`. What it shows never leaves here. */
export async function showsTyped(box: ElementHandle, text: string): Promise<boolean> {
  const read = async () =>
    (await isConnected(box)) && plain(await box.inputValue()) === plain(text);
  return Promise.race([read().catch(unread), setTimeout(READ_MS, false)]);
}
