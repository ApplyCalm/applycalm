// What tab-host.ts runs for hold-gaps.e2e.ts: a page that tries each way a form could once leave
// without the person's own press (ARCHITECTURE §4.4).
import { once } from "node:events";
import type { WebContents } from "electron";
import { inPage, pressesOf, type Run, sitesOf, type Tab } from "./tab-press.ts";

/** Sends Enter to `page` as the keyboard does, or going down again as a held key does. */
async function enters(page: WebContents, held: boolean) {
  const noted = once(page, "before-input-event");
  page.sendInputEvent({
    type: "keyDown",
    keyCode: "Enter",
    ...(held ? { modifiers: ["isautorepeat"] } : {}),
  });
  page.sendInputEvent({ type: "char", keyCode: "Enter" });
  page.sendInputEvent({ type: "keyUp", keyCode: "Enter" });
  await noted;
}

/**
 * Enter held since a button outside the page gave the page the keyboard, and then pressed in it:
 * every key the page heard, and the forms its tab held.
 */
async function holdsKey(tab: Tab) {
  const { page } = tab;
  // A page that was never read draws nothing in a hidden window, and so takes no input.
  await tab.reader.snapshot();
  await inPage(page, 'document.getElementById("name").focus()');
  await enters(page, true);
  const sent = new Promise<void>((done) => page.once("did-frame-navigate", () => done()));
  await enters(page, false);
  await sent;
  return { keys: await inPage(page, "window.keys.splice(0)"), sites: sitesOf(tab) };
}

async function gapsIn(tab: Tab) {
  return { holdsKey: await holdsKey(tab) };
}

export const gapsOfTab = (run: Run): Promise<void> => pressesOf(run, gapsIn);
