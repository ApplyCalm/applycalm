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
import { takesFind } from "../../src/main/page-find.ts";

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

/** The find shortcut's taker, as the app has it, and how often it was asked for. */
function shortcut() {
  let asked = 0;
  const takesKey = takesFind(() => {
    asked += 1;
  });
  return { takesKey, asked: () => asked };
}

/** Gives how often `press` asked for find on page and which of its keys `page` lost. */
function finds(page: WebContents, askedFor: () => number) {
  let lost: boolean[] = [];
  page.on("before-input-event", (event, { type }) => {
    if (type === "keyDown") lost.push(event.defaultPrevented);
  });
  /**
   * Presses the shortcut, its first key alone before it, again as a key held down does, then F
   * alone, as Electron sends the person's keys. `counted` is what `counts` says after each.
   */
  const press = async (counts: () => boolean) => {
    const before = askedFor();
    lost = [];
    const counted: boolean[] = [];
    const mod = process.platform === "darwin" ? "meta" : "control";
    for (const [keyCode, ...modifiers] of [
      [mod, mod],
      ["f", mod],
      ["f", mod, "isautorepeat"],
      ["f"],
    ] as const) {
      const heard = once(page, "before-input-event");
      page.sendInputEvent({ type: "keyDown", keyCode, modifiers: [...modifiers] });
      await heard;
      counted.push(counts());
      page.sendInputEvent({ type: "keyUp", keyCode });
    }
    return { asked: askedFor() - before, lost, counted };
  };
  return { press };
}

const inPage = (page: WebContents, code: string): Promise<unknown> => page.executeJavaScript(code);
const FOCUS = "document.activeElement.id";

/**
 * Asks for words before `place` gives the tab its size, as a person can right after a page opens.
 * Gives how many outcomes came before the size, and what the search found.
 */
async function searchBeforeSize(
  page: WebContents,
  { ask, heard, stop }: ReturnType<typeof asker>,
  place: () => void,
) {
  const asked = ask({ text: "HIVE", forward: true, fresh: true });
  // Each answer of the page is a turn in which a search it already runs can end.
  for (let turn = 0; turn < 50; turn += 1) await inPage(page, "0");
  const before = heard();
  place();
  const found = await asked;
  stop();
  return { before, found };
}

/** What each search and step on `page` found, and what those asked for during an act left alone. */
async function searchesOn(page: WebContents, { ask, heard, stop }: ReturnType<typeof asker>) {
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
  const between = await agentMoves(page, askDuring);
  const waitedAgain = await between.asked;
  // A bar closed and opened again during one act: the late stop leaves the new words' search.
  await agentMoves(page, async () => stop());
  const reopened = await ask({ text: "HIVE", forward: true, fresh: true });
  const onward = await ask({ text: "HIVE", forward: true, fresh: false });
  // Each press of Next while the act runs is a step of its own.
  const twice = await agentMoves(page, async () => {
    void ask({ text: "HIVE", forward: true, fresh: false });
    return { asked: ask({ text: "HIVE", forward: true, fresh: false }) };
  });
  const both = await twice.asked;
  stop();
  return {
    searches: [words, next, back, around, none, waited, waitedAgain, reopened, onward, both],
    during: { focus: during.focus, found: during.found },
    between: { focus: between.focus, found: between.found },
  };
}

export async function findOnTab(run: { readonly page: string; readonly result: string }) {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { takesKey, asked } = shortcut();
  const tab = openTab(window, {
    takesKey,
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  const { page } = tab;
  const finder = asker(page);
  const { press } = finds(page, asked);
  const open = async () => {
    await tab.open(new URL(run.page));
    if (page.isLoading()) await once(page, "did-stop-loading");
  };
  await open();
  const unsized = await searchBeforeSize(page, finder, () => {
    tab.place({ x: 0, y: 0, ...SIZE });
  });
  // The next searches start at the top of the page again.
  await open();
  let taken = 0;
  const owner = agentDrives(page, () => {
    taken += 1;
  });
  const seen = {
    unsized,
    ...(await searchesOn(page, finder)),
    guard: {
      taken,
      persons: owner.isPersons(),
      mayPost: mayPost(page, Date.now()),
    },
  };
  const takes = await press(owner.isPersons);
  owner.stop();
  // An act that only waits sends no press, so the shortcut then is the person's as well.
  const again = agentDrives(page, () => undefined);
  const waits = await asAgent(page, () => press(again.isPersons));
  again.stop();
  const posts = await press(() => mayPost(page, Date.now()));
  writeFileSync(run.result, JSON.stringify({ ...seen, takes, waits, posts }));
  window.destroy();
}
