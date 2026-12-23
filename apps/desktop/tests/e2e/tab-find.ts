// What tab-host.ts runs for tab-find.e2e.ts: searches of a page while the agent has the tab, one
// of them asked for while an act of the agent's runs. It gives what each found, and what the
// guard's own notes say of the person after them.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { findOn, type PageAsk, type PageFound } from "@applycalm/browser-engine/find";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { agentMoves, asAgent, mayPost } from "@applycalm/browser-engine/presses";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";
import { hearFind } from "../../src/main/page-find.ts";

const SIZE = { width: 1000, height: 800 };

/** A finder on `page` whose `ask` gives what the ask found, and how many outcomes came so far. */
function asker(page: WebContents) {
  let heard = 0;
  let next = Promise.withResolvers<PageFound>();
  const finder = findOn(page, (found) => {
    heard += 1;
    next.resolve(found);
  });
  const ask = (asked: PageAsk): Promise<PageFound> => {
    next = Promise.withResolvers<PageFound>();
    finder.look(asked);
    return next.promise;
  };
  return { ask, heard: () => heard, stop: finder.stop };
}

/**
 * Presses the find shortcut in `page`, again as a key held down does, then F alone, as Electron
 * sends the person's keys. It gives how often find was asked for, and which presses the page lost.
 */
async function pressFind(page: WebContents) {
  let asked = 0;
  hearFind(page, () => {
    asked += 1;
  });
  const lost: boolean[] = [];
  page.on("before-input-event", (event, { type }) => {
    if (type === "keyDown") lost.push(event.defaultPrevented);
  });
  const mod = process.platform === "darwin" ? "meta" : "control";
  for (const modifiers of [[mod], [mod, "isautorepeat"], []] as const) {
    const heard = once(page, "before-input-event");
    page.sendInputEvent({ type: "keyDown", keyCode: "f", modifiers: [...modifiers] });
    await heard;
    page.sendInputEvent({ type: "keyUp", keyCode: "f" });
  }
  return { asked, lost };
}

const inPage = (page: WebContents, code: string): Promise<unknown> => page.executeJavaScript(code);
const FOCUS = "document.activeElement.id";

export async function findOnTab(run: { readonly page: string; readonly result: string }) {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  tab.place({ x: 0, y: 0, ...SIZE });
  const { page } = tab;
  await tab.open(new URL(run.page));
  if (page.isLoading()) await once(page, "did-stop-loading");
  let taken = 0;
  const owner = agentDrives(page, () => {
    taken += 1;
  });
  const { ask, heard, stop } = asker(page);
  const words = await ask({ text: "HIVE", forward: true, fresh: true });
  const next = await ask({ text: "HIVE", forward: true, fresh: false });
  const back = await ask({ text: "HIVE", forward: false, fresh: false });
  const around = await ask({ text: "HIVE", forward: false, fresh: false });
  const none = await ask({ text: "orchid", forward: true, fresh: true });
  // The act has the field when the person asks, so the search waits until the act has ended.
  const askDuring = async () => {
    await inPage(page, "document.getElementById('name').focus()");
    const before = heard();
    const asked = ask({ text: "HIVE", forward: true, fresh: true });
    const focus = await inPage(page, FOCUS);
    return { asked, focus, found: heard() - before };
  };
  const during = await asAgent(page, askDuring);
  const waited = await during.asked;
  // Between two inputs of one act, the act still runs though none of its input does.
  const between = await agentMoves(askDuring);
  const waitedAgain = await between.asked;
  // A bar closed and opened again during one act: the late stop leaves the new words' search.
  await agentMoves(async () => stop());
  const reopened = await ask({ text: "HIVE", forward: true, fresh: true });
  const onward = await ask({ text: "HIVE", forward: true, fresh: false });
  stop();
  const seen = {
    searches: [words, next, back, around, none, waited, waitedAgain, reopened, onward],
    during: { focus: during.focus, found: during.found },
    between: { focus: between.focus, found: between.found },
    guard: {
      taken,
      persons: owner.isPersons(),
      mayPost: mayPost(page, Date.now()),
    },
  };
  owner.stop();
  const shortcut = await pressFind(page);
  writeFileSync(run.result, JSON.stringify({ ...seen, shortcut }));
  window.destroy();
}
