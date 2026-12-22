// What tab-host.ts runs for boxes.e2e.ts: whose a box is while a turn works, and which box holds the
// agent's reads, acts and debugger, on tabs that open others. No box is drawn (page-boxes.ts).
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { afterBoxes, boxWaits, forgetBoxes } from "@applycalm/browser-engine/boxes";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { relayTabOf } from "@applycalm/browser-engine/relay";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { BrowserWindow, type WebContents } from "electron";
import {
  answerIn,
  boxThenAgent,
  casesOfTab,
  clicks,
  opens,
  othersAnswer,
  pressIn,
  reads,
  SHORT_MS,
  shows,
  type Tab,
  titleOf,
  withChild,
} from "./tab-box-steps.ts";
import { crashesLoading } from "./tab-crash.ts";
import { frameWatchOf } from "../../../../packages/browser-engine/src/frames.ts";
import { actOn, inPage, type Run } from "./tab-press.ts";

const acting = (tab: Tab) => ({
  ...tab,
  held: [],
  ends: [],
  letGo: { count: 0, noted: Promise.resolve() },
  ending: [],
  waiting: [],
});
const scopeOf = ({ run }: Tab) => ({
  folder: dirname(run.result),
  confirmedSites: [run.page],
  ended: new AbortController().signal,
});

/** The box `page` opens now, once drawn for the person, and what it hears of their OK. */
async function answered(tab: Tab, page: WebContents) {
  await inPage(page, clicks("#clear"));
  const box = await tab.boxes.next();
  box.answer(true);
  return [box.words, await answerIn(page)];
}

/** What the box `page` opens now hears when nobody is asked, as the agent's does. */
async function cancelled(tab: Tab, page: WebContents) {
  await inPage(page, `document.querySelector("#clear").click()`);
  return [await answerIn(page), tab.boxes.drawn.length];
}

/** The page opens a box while a turn with no tools on the tab works, as one that tailors a CV. */
async function duringOther(tab: Tab) {
  await opens(tab);
  tab.toolless = true;
  return answered(tab, tab.page);
}

/** The person works in a tab the page opened, while the agent acts on the first. */
async function besideAgent(tab: Tab) {
  const child = await withChild(tab);
  const before = await cancelled(tab, child);
  await shows(tab, child);
  const onShow = await answered(tab, child);
  await pressIn(child);
  tab.controls.show(0);
  const act = await actOn(acting(tab), { kind: "type", name: "Full name" });
  return { before, onShow, act, pressed: await answered(tab, child) };
}

/** The boxes the agent's own move and act open are its own, whatever turn the tab is thought of. */
async function byAgent(tab: Tab) {
  tab.toolless = true;
  await opens(tab, "?welcome");
  const heard = [await reads(tab)];
  await actOn(acting(tab), { kind: "type", name: "Full name" });
  heard.push(await reads(tab));
  return { heard, drawn: tab.boxes.drawn.length };
}

/** An act that does nothing leaves the page in the person's hands, and one that acts takes it. */
async function refusedActs(tab: Tab) {
  await opens(tab);
  const read = await tab.reader.snapshot();
  const seen = [...elementsOf("read" in read ? read.read.tree : "")];
  const refOf = (name: string) => seen.find(([, element]) => element.name === name)?.[0] ?? "";
  const act = (asked: Act) => actTab(tab.reader, scopeOf(tab), asked);
  await pressIn(tab.page);
  const refused = [
    await act({ kind: "click", ref: "e999" }),
    await act({ kind: "select", ref: refOf("Shift"), option: "Noon" }),
    await act({ kind: "click", ref: refOf("Submit application") }),
  ];
  const still = await answered(tab, tab.page);
  const done = await act({ kind: "select", ref: refOf("Shift"), option: "Night" });
  const taken = await cancelled(tab, tab.page);
  await pressIn(tab.page);
  const ticked = await actOn(acting(tab), { kind: "check", name: "I can work nights" });
  return { refused, still, done, taken, ticked, tickTakes: await cancelled(tab, tab.page) };
}

/** The person presses in the agent's tab, and then a new turn of the agent's starts on it. */
async function nextTurn(tab: Tab) {
  await opens(tab);
  await pressIn(tab.page);
  const pressed = await answered(tab, tab.page);
  forgetBoxes(tab.page);
  return { pressed, next: await cancelled(tab, tab.page) };
}

/** A box in a tab of another site holds the reader that has yet to connect, and no other. */
async function elsewhere(tab: Tab) {
  const child = await withChild(tab, "?opens=board");
  const apart = child.getOSProcessId() !== tab.page.getOSProcessId();
  const box = await boxThenAgent(tab, child);
  const connecting = await titleOf(tab.reader);
  box.answer(true);
  const connected = await titleOf(tab.reader);
  const next = await boxThenAgent(tab, child);
  const act = await actOn(acting(tab), { kind: "click", name: "Next" });
  const beside = [await titleOf(tab.reader), act];
  next.answer(true);
  return { apart, connecting, connected, beside };
}

/** The agent's act on a page that a box of the person's holds. */
async function actsMeanwhile(tab: Tab) {
  await opens(tab);
  await titleOf(tab.reader);
  const box = await boxThenAgent(tab);
  const scope = scopeOf(tab);
  const scroll = { kind: "scroll", direction: "down" } as const;
  const held = await actTab(tab.reader, scope, scroll);
  box.answer(true);
  await titleOf(tab.reader);
  return { held, after: await actTab(tab.reader, scope, scroll) };
}

/** A relay lets go of a tab with a box open, and the next takes it before the person answers. */
async function takenAgain(tab: Tab) {
  await opens(tab);
  const first = relayTabOf(tab.page);
  first.attach();
  const box = await boxThenAgent(tab);
  first.detach();
  const next = relayTabOf(tab.page);
  if (!next.isAttached()) next.attach();
  box.answer(true);
  await othersAnswer(tab.page);
  return [next.isAttached(), tab.page.debugger.isAttached()];
}

/** A reader ends with a box open in a tab the page opened, and the next reads after the answer. */
async function readAgain(tab: Tab) {
  const child = await withChild(tab, "?opens=board");
  await titleOf(tab.reader);
  const box = await boxThenAgent(tab, child);
  await tab.reader.close();
  const next = pageReaderFor(tab.page, SHORT_MS);
  try {
    const held = await titleOf(next);
    box.answer(true);
    await othersAnswer(child);
    return { held, after: await titleOf(next), attached: child.debugger.isAttached() };
  } finally {
    await next.close();
  }
}

/** A box waits in a tab, and a page elsewhere loses its main frame as its renderer crashes. */
async function frameGone(tab: Tab) {
  await opens(tab);
  const box = await boxThenAgent(tab);
  const page = new BrowserWindow({ show: false }).webContents;
  // As in the app, whose watch reads the main frame before the crash: Electron then calls it gone.
  frameWatchOf(page);
  const held = new Promise<readonly boolean[]>((done) => {
    page.on("did-stop-loading", () => {
      if (page.mainFrame.isDestroyed())
        done([page.isDestroyed(), page.isCrashed(), boxWaits(page)]);
    });
  });
  await crashesLoading(page, tab.run.page);
  const seen = await held;
  box.answer(true);
  page.close();
  return seen;
}

/** Two steps wait for a box to go, and the first throws. The app hears of it once. */
async function throwingStep(tab: Tab) {
  await opens(tab);
  const box = await boxThenAgent(tab);
  const thrown: string[] = [];
  const others = process.listeners("uncaughtException");
  process.removeAllListeners("uncaughtException");
  process.on("uncaughtException", (cause: Error) => thrown.push(cause.message));
  try {
    const ran = new Promise<string>((done) => {
      afterBoxes(tab.page, () => {
        throw new Error("A made-up step failed");
      });
      afterBoxes(tab.page, () => done("ran"));
    });
    box.answer(true);
    return [await ran, thrown];
  } finally {
    process.removeAllListeners("uncaughtException");
    for (const other of others) process.on("uncaughtException", other);
  }
}

export const boxOwnersOfTab = (run: Run): Promise<void> =>
  casesOfTab(run, {
    duringOther,
    besideAgent,
    byAgent,
    refusedActs,
    nextTurn,
    elsewhere,
    actsMeanwhile,
    takenAgain,
    readAgain,
    frameGone,
    throwingStep,
  });
