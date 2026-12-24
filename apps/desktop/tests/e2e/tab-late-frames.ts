// What tab-host.ts runs for late-frames.e2e.ts: first reads of a page whose form is in a frame of
// another frame, while Chromium's answer to Playwright about the inner one comes late or never.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 1200 };

interface Run {
  readonly page: string;
  readonly result: string;
}

const ASKED = "Page.getFrameTree";
/** What a second read stays well below, unless it waits again for a frame the first gave up on. */
const QUICK_MS = 2000;

/**
 * Answers nothing about `page`'s inner frame until `ms` have passed, and gives the way to end that.
 * Each question of that session waits in its order, as when Chromium itself is slow to answer.
 */
function tellsLate(page: WebContents, ms: number): () => void {
  const { debugger: debuggee } = page;
  const send = debuggee.sendCommand.bind(debuggee);
  const asked: string[] = [];
  let answers: Promise<void> | undefined;
  const late = async (method: string, params?: unknown, session?: string): Promise<unknown> => {
    if (method === ASKED && session !== undefined) asked.push(session);
    // The page's own session asks first. The outer frame's is next, and its answer names the inner.
    if (session !== undefined && session === asked[1])
      await (answers ??= new Promise((done) => setTimeout(done, ms)));
    return send(method, params, session);
  };
  Object.assign(debuggee, { sendCommand: late });
  return () => Object.assign(debuggee, { sendCommand: send });
}

/** Whether a read shows the form in the inner frame, or why there was no read. */
async function readsForm(reader: PageReader): Promise<boolean | string> {
  const read = await reader.snapshot();
  return "read" in read ? read.read.tree.includes('textbox "First name') : read.refused;
}

/** What two reads in a row show, by a reader whose Playwright first hears of the frames now. */
async function readsAfter(page: WebContents, address: string, ms: number) {
  const reader = pageReaderFor(page);
  await navigateTab(page, reader, address, { kind: "job-link" });
  if (page.isLoading()) await once(page, "did-stop-loading");
  const end = tellsLate(page, ms);
  try {
    const first = await readsForm(reader);
    const began = performance.now();
    const second = await readsForm(reader);
    return { first, second, quick: performance.now() - began < QUICK_MS };
  } finally {
    end();
    await reader.close();
  }
}

export async function lateFramesOfTab(run: Run): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  try {
    const seen = {
      soon: await readsAfter(page, run.page, 400),
      later: await readsAfter(page, run.page, 1500),
      never: await readsAfter(page, run.page, 600_000),
    };
    writeFileSync(run.result, JSON.stringify(seen));
  } finally {
    window.destroy();
  }
}
