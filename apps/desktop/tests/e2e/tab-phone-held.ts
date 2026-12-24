// What tab-host.ts runs for phone-stream-ends.e2e.ts too: the stream of a tab whose form waits for the
// person's Send it, which keeps the page's debugger from answering (held.ts).
import { writeFileSync } from "node:fs";
import { dropForms } from "@applycalm/browser-engine/held";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";
import { moves, type Numbered, numberIn, numbers, takes, watches } from "./tab-phone-viewer.ts";
import { inPage, type Run } from "./tab-press.ts";

const SIZE = { width: 1000, height: 800 };
const isOld = (picture: Numbered) => numberIn(picture) < picture.mark;

/** Pictures come on while a form waits, also for a phone that comes then, and after it is dropped. */
async function whileHeld(page: WebContents, held: Promise<void>, agent: boolean) {
  await numbers(page);
  // Electron asks a page nothing while a load of it waits, but its own frame answers.
  const main = page.mainFrame;
  const reader = pageReaderFor(page);
  if (agent) await reader.snapshot();
  const first = watches(page, true, main);
  await moves(main);
  await takes(first, 3);
  void inPage(main, 'document.querySelector("form").submit(); null');
  await held;
  await takes(first, 5);
  first.viewer.leave();
  await inPage(main, "window.moving = false; shows(5); null");
  const late = watches(page, true, main);
  const came = numberIn(await late.next());
  await moves(main);
  await takes(late, 3);
  dropForms();
  await takes(late, 5);
  late.viewer.leave();
  await reader.close();
  return { came, old: [...first.pictures, ...late.pictures].filter(isOld).length };
}

async function inHeldTab(address: string, agent: boolean) {
  const window = new BrowserWindow({ show: false, ...SIZE });
  const { promise: held, resolve } = Promise.withResolvers<void>();
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => !agent,
    agentHas: () => agent,
    noMoreBoxes: () => "",
    forms: { takes: () => true, held: () => resolve(), ended: () => undefined },
  });
  tab.place({ x: 0, y: 0, ...SIZE });
  await tab.page.loadURL(address);
  try {
    return await whileHeld(tab.page, held, agent);
  } finally {
    window.destroy();
  }
}

export async function phoneHeldOfTab({ page: address, result }: Run): Promise<void> {
  const seen = { own: await inHeldTab(address, false), beside: await inHeldTab(address, true) };
  writeFileSync(result, JSON.stringify(seen));
}
