// What tab-host.ts runs for menu-keys.e2e.ts: the person presses a key in a tab of theirs, then the
// page sends its form by itself. It gives which keys let the form go (ARCHITECTURE §4.4).
import { once } from "node:events";
import { dropForms } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { KeyboardInputEvent } from "electron";
import { menuOnly } from "../../src/main/page-keys.ts";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";
import { waitsFor } from "./tab-waits.ts";

const MAC = process.platform === "darwin";
const MOD = MAC ? "meta" : "control";

const KEYS: Readonly<Record<string, Pick<KeyboardInputEvent, "keyCode" | "modifiers">>> = {
  copy: { keyCode: "c", modifiers: [MOD] },
  selectAll: { keyCode: "a", modifiers: [MOD] },
  zoomOut: { keyCode: "-", modifiers: [MOD] },
  paste: { keyCode: "v", modifiers: [MOD] },
  enter: { keyCode: "Enter" },
  letter: { keyCode: "c" },
};

const SENDS = 'document.querySelector("form").requestSubmit(); null';

/** Whether the page's form is held or reached its site, sent just after the person's press of `key`. */
async function afterKey({ page, reader, run, waiting }: Tab, key: string): Promise<string> {
  // The agent's move here ends the presses before it.
  await navigateTab(page, reader, run.page, { kind: "job-link" });
  const heard = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: "", ...KEYS[key] });
  await waitsFor(`the tab to hear ${key}`, heard);
  const held = new Promise<string>((done) => waiting.push(() => done("held")));
  const sent = once(page, "did-navigate").then(() => "sent");
  await inPage(page.mainFrame, SENDS);
  const end = await waitsFor(`the form after ${key}`, Promise.race([held, sent]));
  waiting.splice(0);
  dropForms();
  return end;
}

async function keysIn(tab: Tab): Promise<Record<string, string>> {
  const ends: Record<string, string> = {};
  for (const key of Object.keys(KEYS)) ends[key] = await afterKey(tab, key);
  return ends;
}

export const menuKeysOfTab = (run: Run): Promise<void> =>
  pressesOf(run, keysIn, { menuOnly: (input) => menuOnly(input, MAC) });
