// Holds a read until Playwright knows every frame the tab's page shows. Playwright that has just
// connected learns of a frame in another site's frame only later, and a read before then would
// leave the frame out and tell nobody.
import type { WebContents } from "electron";
import type { Page } from "playwright-core";
import { framesOf } from "./frames.ts";

/** How often the wait looks again. */
const LOOK_MS = 50;
/** How long a page is held for a frame Playwright may never hear of. */
const LIMIT_MS = 3000;

/** What ends the wait before its limit. */
interface Ends {
  readonly over: boolean;
}

/** How many frames of a document a wait gave up on. */
interface Missed {
  readonly document: number;
  readonly frames: number;
}

const missedIn = new WeakMap<Page, Missed>();

/**
 * Waits until `tab` has as many frames as `page` shows, for LIMIT_MS at most or until `time` is
 * over. `document` counts the page's documents. A frame it waited for in vain is not
 * waited for again in the same document, so later reads are as fast as without it.
 */
export async function framesKnown(
  { page, document }: { readonly page: WebContents; readonly document: () => number },
  tab: Page,
  time: Ends,
): Promise<void> {
  const missing = () => framesOf(page).length - tab.frames().length;
  const missed = missedIn.get(tab);
  // One that came or went since is no longer missed, so the next new frame is waited for.
  const still = missed?.document === document() ? Math.min(missed.frames, missing()) : 0;
  const allowed = Math.max(0, still);
  const ends = performance.now() + LIMIT_MS;
  while (missing() > allowed && !time.over && performance.now() < ends)
    await new Promise((look) => setTimeout(look, LOOK_MS));
  const left = Math.max(0, missing());
  // A wait that was cut short gave up on none, and only learns which of those given up on came.
  const given = time.over ? missedIn.get(tab) : { document: document(), frames: left };
  if (given?.document === document())
    missedIn.set(tab, { ...given, frames: Math.min(given.frames, left) });
}
