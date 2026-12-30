// What tab-host.ts runs for boxes.e2e.ts: which answer to a page's box counts as the person's press,
// so the form the page then sends leaves its tab. No box is drawn (page-boxes.ts), and the clock
// stands in for the time a person takes.
import {
  agentDrivesPresses,
  agentMoves,
  PRESS_COUNTS_MS,
  personHandsBack,
} from "@applycalm/browser-engine/presses";
import type { WebContents } from "electron";
import {
  casesOfTab,
  clicks,
  opens as moves,
  pressIn,
  shows,
  type Tab,
  titleOf,
  withChild,
} from "./tab-box-steps.ts";
import { postsRefused } from "../../../../packages/browser-engine/src/posts.ts";
import { inPage, personSubmits, type Run } from "./tab-press.ts";

const LONG_MS = PRESS_COUNTS_MS + 1000;
/** How far the clock runs ahead of this computer's. */
let ahead = 0;
const passes = () => {
  ahead += LONG_MS;
};

/** Opens the page and reads it, after which it takes a click. */
async function opens(tab: Tab): Promise<void> {
  await moves(tab);
  await titleOf(tab.reader);
  tab.person = true;
}

/** Whether the form `page` sends next left the tab, or the guard stopped it. */
function formEnds(page: WebContents): Promise<string> {
  const before = postsRefused(page);
  return new Promise((ended) => {
    page.once("did-stop-loading", () => {
      const { pathname } = new URL(page.getURL());
      ended(postsRefused(page) === before ? `sent to ${pathname}` : "stopped");
    });
  });
}

/** Sends the page's form as a script does, which asks nothing first. */
function sends(page: WebContents): Promise<string> {
  const ended = formEnds(page);
  void inPage(page, `setTimeout(() => document.querySelector("#apply").submit())`);
  return ended;
}

/** A box that a press of the person's in `page` opened, which waits for their answer. */
async function pressedBox(tab: Tab, button = "#clear", page = tab.page) {
  await pressIn(page);
  await inPage(page, clicks(button));
  return tab.boxes.next();
}

/** The person presses Submit, and reads the site's "Are you sure?" for longer than a press counts. */
async function submit(tab: Tab) {
  await opens(tab);
  const ended = formEnds(tab.page);
  await personSubmits(tab.page);
  const box = await tab.boxes.next();
  passes();
  box.answer(true);
  return ended;
}

/** Runs `meanwhile` between a box and its answer, `accept`, which comes late. */
const answers =
  (accept: boolean, meanwhile: (tab: Tab) => unknown = () => undefined, button?: string) =>
  async (tab: Tab) => {
    await opens(tab);
    const box = await pressedBox(tab, button);
    passes();
    await meanwhile(tab);
    box.answer(accept);
    return sends(tab.page);
  };

/** Two boxes in a row, each read for longer than a press counts. */
async function twice(tab: Tab) {
  await opens(tab);
  const first = await pressedBox(tab);
  passes();
  first.answer(true);
  await inPage(tab.page, clicks("#clear"));
  const second = await tab.boxes.next();
  passes();
  second.answer(true);
  return sends(tab.page);
}

/** The page sends its form once the OK, too, is longer ago than a press counts. */
async function later(tab: Tab) {
  await opens(tab);
  (await pressedBox(tab)).answer(true);
  passes();
  return sends(tab.page);
}

/** A box the page opened with no press before it, or one too long before. */
const unpressed = (before: (tab: Tab) => Promise<void>) => async (tab: Tab) => {
  await opens(tab);
  await before(tab);
  passes();
  await inPage(tab.page, clicks("#clear"));
  (await tab.boxes.next()).answer(true);
  return sends(tab.page);
};

/** The person's OK in a tab the page opened, and what the first tab then sends. */
async function otherTab(tab: Tab) {
  const child = await withChild(tab, "?opens=board");
  tab.person = true;
  await shows(tab, child);
  const box = await pressedBox(tab, "#clear", child);
  passes();
  box.answer(true);
  return [await sends(child), await sends(tab.page)];
}

export function boxOksOfTab(run: Run): Promise<void> {
  const { now } = Date;
  Date.now = () => now() + ahead;
  return casesOfTab(run, {
    submit,
    ok: answers(true),
    alert: answers(true, undefined, "#told"),
    twice,
    cancel: answers(false),
    later,
    neverPressed: unpressed(async () => undefined),
    longPressed: unpressed((tab) => pressIn(tab.page)),
    handedBack: answers(true, (tab) => personHandsBack(tab.page)),
    takenAgain: answers(true, async ({ page }) => {
      personHandsBack(page);
      await pressIn(page);
      passes();
    }),
    pressedAgain: answers(true, async ({ page }) => {
      await pressIn(page);
      passes();
    }),
    agentDrives: answers(true, (tab) => agentDrivesPresses(tab.page, {})),
    agentMoved: answers(true, ({ page }) => agentMoves(page, async () => undefined)),
    otherTab,
  });
}
