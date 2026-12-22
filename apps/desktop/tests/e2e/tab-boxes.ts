// What tab-host.ts runs for boxes.e2e.ts: a page that opens boxes with alert() and confirm(), while
// the agent has its tab and while the person has it. No box is drawn (page-boxes.ts).
import { boxWaits, forgetBoxes } from "@applycalm/browser-engine/boxes";
import { navigateWithin } from "@applycalm/browser-engine/navigate";
import { Schema } from "effect";
import type { WebContents } from "electron";
import {
  answerIn,
  boxThenAgent,
  casesOfTab,
  clicks,
  opens,
  othersAnswer,
  reads,
  SHORT_MS,
  shows,
  type Tab,
  titleOf,
  withChild,
} from "./tab-box-steps.ts";
import { actOn, inPage, personSubmits, type Run } from "./tab-press.ts";

/** Where the person's press took the page: its next address, or the title it gave itself. */
function pressEnded(page: WebContents): Promise<string> {
  return new Promise((ended) => {
    page.once("did-navigate", (_event, address) => ended(new URL(address).pathname));
    page.once("page-title-updated", (_event, title) => ended(title));
  });
}

/** The person's Submit once the agent's turn is over, with its reader still connected. */
async function submitsAfterTurn(tab: Tab, accept: boolean) {
  await opens(tab);
  const read = await titleOf(tab.reader);
  tab.person = true;
  const ended = pressEnded(tab.page);
  await personSubmits(tab.page);
  const box = await tab.boxes.next();
  await othersAnswer(tab.page);
  box.answer(accept);
  return { read, asked: [box.kind, box.words], ended: await ended };
}

const submitsOk = (tab: Tab) => submitsAfterTurn(tab, true);
const submitsCancel = (tab: Tab) => submitsAfterTurn(tab, false);

/** Boxes in the agent's time: as a page opens, while its reader connects, and from its acts. */
async function agentsBoxes(tab: Tab) {
  const { page, boxes } = tab;
  await opens(tab, "?welcome");
  const welcome = [await reads(tab), await reads(tab)];
  const acting = {
    ...tab,
    held: [],
    ends: [],
    letGo: { count: 0, noted: Promise.resolve() },
    ending: [],
    waiting: [],
  };
  const named = await actOn(acting, { kind: "type", name: "Full name" });
  const typed = [named, await reads(tab)];
  const next = await actOn(acting, { kind: "click", name: "Next" });
  const pressed = [next, await reads(tab), await answerIn(page)];
  return { welcome, typed, pressed, drawn: boxes.drawn.length };
}

/** A reader that connects between boxes, then a read once the page has opened its last one. */
async function oftenAsked(tab: Tab) {
  await opens(tab, "?often");
  const connected = await titleOf(tab.reader);
  await opens(tab, "?often");
  await inPage(tab.page, "all.promise");
  const [read, ...said] = await reads(tab);
  const words = said.map((each) => [String(each).slice(0, 8), String(each).length]);
  return { connected, read, told: words, drawn: tab.boxes.drawn.length };
}

/** A box the person's page shows before the agent's reader connects, then the person's OK. */
async function openBefore(tab: Tab, open: () => void) {
  tab.person = true;
  open();
  const box = await tab.boxes.next();
  tab.person = false;
  const held = await reads(tab);
  box.answer(true);
  return { words: box.words, held, after: await titleOf(tab.reader) };
}

const openWhileParsed = (tab: Tab) =>
  openBefore(tab, () => void tab.page.loadURL(`${tab.run.page}?welcome`));

async function openLater(tab: Tab) {
  await tab.page.loadURL(tab.run.page);
  return openBefore(tab, () => void inPage(tab.page, clicks("#clear")));
}

/** The person's box still open as the agent gets the tab: its reads and its acts wait for it. */
async function handedBack(tab: Tab) {
  const { page, reader } = tab;
  await opens(tab);
  await titleOf(reader);
  const box = await boxThenAgent(tab);
  const act = await reader.inRead(async () => "acted");
  const heard = [act ?? "no act", await titleOf(reader)];
  // The person answers while the agent's next read waits.
  const waits = titleOf(reader);
  await othersAnswer(page);
  box.answer(true);
  heard.push(await waits);
  return { heard, answered: await answerIn(page) };
}

/** The agent's moves while the person's box is open: none starts until they answer it. */
async function movedOn(tab: Tab) {
  await opens(tab);
  await titleOf(tab.reader);
  const box = await boxThenAgent(tab);
  const move = navigateWithin(SHORT_MS);
  const to = `${tab.run.page}?moved`;
  const held = await move(tab.page, tab.reader, to, { kind: "job-link" });
  box.answer(false);
  const stays = [await answerIn(tab.page), new URL(tab.page.getURL()).search];
  const moved = await opens(tab, "?moved");
  return { held, stays, moved: "opened" in moved, after: await titleOf(tab.reader) };
}

/** The person's own move with their box open, which its page holds back as the reader ends. */
async function endsWhileMoving(tab: Tab) {
  await opens(tab);
  await titleOf(tab.reader);
  const box = await boxThenAgent(tab);
  tab.person = true;
  const moved = new Promise<string>((done) => {
    tab.page.once("did-navigate", (_event, address) => done(new URL(address).search));
  });
  void tab.page.loadURL(`${tab.run.page}?moved`);
  await othersAnswer(tab.page);
  await tab.reader.close();
  box.answer(true);
  return moved;
}

/** Two tabs with the person's box open each, the first of which closes with its reader connected. */
async function closedWithBox(tab: Tab) {
  // A tab on this one's own site shares its process, where its box holds both.
  const child = await withChild(tab, "?opens=board");
  await titleOf(tab.reader);
  await boxThenAgent(tab);
  const other = await boxThenAgent(tab, child);
  const gone = new Promise<void>((done) => tab.page.once("destroyed", () => done()));
  tab.page.close();
  await gone;
  // What a turn still at work asks of a tab that has gone finds nothing there.
  forgetBoxes(tab.page);
  const held = boxWaits(tab.page);
  other.answer(false);
  return held;
}

/** Boxes of a tab the page opened: the agent's as it opens, then the person's Submit there. */
async function inChild(tab: Tab) {
  const { boxes, reader } = tab;
  const child = await withChild(tab);
  const agents = [await reads(tab), boxes.drawn.length];
  tab.person = true;
  await shows(tab, child);
  const ended = pressEnded(child);
  await personSubmits(child);
  const box = await boxes.next();
  tab.person = false;
  const held = await titleOf(reader);
  await othersAnswer(child);
  box.answer(true);
  return { agents, held, asked: box.words, ended: await ended };
}

/** Boxes of a frame from another site: the agent's as it opens, then one the person answers. */
async function inFrame(tab: Tab) {
  const { page, boxes, reader } = tab;
  await opens(tab, "?framed=welcome");
  const agents = [await reads(tab), boxes.drawn.length];
  const [frame] = page.mainFrame.frames;
  if (frame === undefined) throw new Error("The page holds no frame");
  tab.person = true;
  await frame.executeJavaScript(clicks("#clear"));
  const box = await boxes.next();
  await othersAnswer(page);
  tab.person = false;
  const held = await titleOf(reader);
  box.answer(true);
  await titleOf(reader);
  const answered: unknown = await frame.executeJavaScript(
    'document.querySelector("output").textContent',
  );
  const apart = frame.osProcessId !== page.mainFrame.osProcessId;
  return { apart, agents, held, asked: box.words, answered };
}

const readPreferences = Schema.decodeUnknownSync(
  Schema.Struct({ safeDialogs: Schema.Boolean, safeDialogsMessage: Schema.String }),
);

/** What each tab tells Electron to offer the person on a page that opens box after box. */
async function offersToStop(tab: Tab) {
  const child = await withChild(tab, "?opens=board");
  return [tab.page, child].map((page) => {
    // Electron's own listener reads them this way, and its types leave the call out.
    const told = readPreferences(
      Reflect.apply(Reflect.get(page, "getLastWebPreferences"), page, []),
    );
    return [told.safeDialogs, told.safeDialogsMessage];
  });
}

export const boxesOfTab = (run: Run): Promise<void> =>
  casesOfTab(run, {
    ok: submitsOk,
    cancel: submitsCancel,
    agent: agentsBoxes,
    often: oftenAsked,
    parsing: openWhileParsed,
    later: openLater,
    handedBack,
    movedOn,
    ending: endsWhileMoving,
    closed: closedWithBox,
    stops: offersToStop,
    child: inChild,
    frame: inFrame,
  });
