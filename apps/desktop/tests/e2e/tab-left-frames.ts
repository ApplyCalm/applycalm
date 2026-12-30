// What tab-host.ts runs for left-frames.e2e.ts: what the app keeps of a frame that left its page,
// and a tab whose emptying was called off before it began.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { formRead, loadsForm } from "@applycalm/browser-engine/form-answers";
import { ownLoad } from "@applycalm/browser-engine/own-load";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents, type WebFrameMain } from "electron";
import { inPage } from "./tab-press.ts";

const SIZE = { width: 1000, height: 800 };

interface Run {
  readonly page: string;
  readonly result: string;
}

/** Runs `script` in `page`, and waits until a frame of it begins a load. */
async function begins(page: WebContents, script: string): Promise<void> {
  const began = once(page, "did-start-navigation");
  await inPage(page, `${script}; null`);
  await began;
}

/** A form loads the frame `frame` of `page`, titled `title`. Gives whether it is known to. */
async function formInto(page: WebContents, frame: WebFrameMain | undefined, title: string) {
  if (frame === undefined) throw new Error(`The page has no frame ${title}`);
  const { frameTreeNodeId: id, url } = frame;
  formRead(page, { frame: id, address: url });
  await begins(page, `document.querySelector("[title=${title}]").src = "/sign-in?name=Mira"`);
  return () => loadsForm(page, { type: "subFrame", frame: id });
}

/** Whether a form loads a frame of `page`, then once that frame left and another one loads. */
async function formOfLeft(page: WebContents) {
  const loaded = await formInto(page, page.mainFrame.frames.at(-1), "Drawn");
  const before = loaded();
  await inPage(page, `document.querySelector("[title=Drawn]").remove(); null`);
  await begins(page, `document.querySelector("[title=Board]").src = "/sign-in"`);
  return { before, after: loaded() };
}

/** Whether a form loads a frame of `page`, then once the tab closed. */
async function formOfClosed(page: WebContents) {
  const loaded = await formInto(page, page.mainFrame.frames.at(-1), "Board");
  const before = loaded();
  const closed = once(page, "destroyed");
  page.close();
  await closed;
  return { before, after: loaded() };
}

/** How a call to empty `page` ends once `over` told it not to, and what the tab still has. */
async function calledOff(page: WebContents, over: AbortSignal) {
  const ended = await emptyPage(page, over).then(
    () => "emptied",
    (cause: unknown) => cause === over.reason,
  );
  return { ended, address: page.getURL(), pages: page.navigationHistory.length() };
}

export async function leftFramesOfTab({ page: address, result }: Run): Promise<void> {
  const window = new BrowserWindow({ show: false, ...SIZE });
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
    sends: { begins: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  try {
    await ownLoad(page, address);
    await ownLoad(page, `${address}?again`);
    const form = await formOfLeft(page);
    const stopped = await calledOff(page, AbortSignal.abort(new Error("The person kept it")));
    writeFileSync(result, JSON.stringify({ form, stopped, closed: await formOfClosed(page) }));
  } finally {
    window.destroy();
  }
}
