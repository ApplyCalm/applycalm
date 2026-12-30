// What tab-host.ts runs for acts-apart.e2e.ts: the person submits a form in one tab while the agent
// acts in another one, whose scripts reach the form or not (ARCHITECTURE §4.4).
import { once } from "node:events";
import { agentPressed, personActs } from "@applycalm/browser-engine/agent-press";
import { dropForms } from "@applycalm/browser-engine/held";
import { agentMoves } from "@applycalm/browser-engine/presses";
import { openPages } from "@applycalm/browser-engine/reach";
import type { WebContents } from "electron";
import {
  inPage,
  openApart,
  personSubmits,
  pressesOf,
  type Run,
  SENDS_BY_WORKER,
  sitesOf,
  type Tab,
  WORKS,
} from "./tab-press.ts";

/** Whether the form left or waits for Send it, once `sends` had the page send it. */
async function endOf(tab: Tab, sends: () => Promise<unknown>) {
  const held = new Promise<string>((done) => tab.waiting.push(() => done("held")));
  const answered = inPage(tab.page, "window.answered()");
  await sends();
  const end = await Promise.race([held, answered]);
  tab.waiting.splice(0);
  sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return end;
}

/** The person's own press on Submit, once the tab heard it. */
async function presses(page: WebContents) {
  const heard = once(page, "before-mouse-event");
  await personSubmits(page);
  await heard;
}

/** The person submits while an act of the agent's runs on `other`. */
const during = (tab: Tab, other: WebContents) =>
  endOf(tab, async () => {
    const act = Promise.withResolvers<void>();
    const acting = agentMoves(other, () => act.promise);
    await presses(tab.page);
    // The act lasts until the page had time to send its form.
    await inPage(tab.page, "new Promise((done) => setTimeout(done, 200))");
    act.resolve();
    await acting;
  });

/** The person presses, `acts` follows, and only then the page sends its form. */
async function after(tab: Tab, acts: () => Promise<unknown>) {
  const { page } = tab;
  await inPage(page, "window.later = true");
  await presses(page);
  await inPage(page, "new Promise((done) => setTimeout(done, 50))");
  await acts();
  const end = await endOf(tab, () => inPage(page, "window.sends(); null"));
  await inPage(page, "window.later = false");
  return end;
}

/** The person presses, `acts` follows, and then the site's worker sends for the page. */
async function byWorkerAfter(tab: Tab, acts: () => Promise<unknown>) {
  const { page } = tab;
  await inPage(page, "window.later = true");
  await presses(page);
  await inPage(page, "new Promise((done) => setTimeout(done, 50))");
  await acts();
  const end = await inPage(page, SENDS_BY_WORKER);
  await inPage(page, "window.later = false");
  sitesOf(tab);
  dropForms();
  for (const each of openPages()) personActs(each);
  return end;
}

/** The agent presses a button on `page`, as step.ts notes it. */
const agentPresses = (page: WebContents) =>
  agentMoves(page, async () => agentPressed(page, Date.now()));

const actsOn = (page: WebContents) => agentMoves(page, async () => undefined);

async function actsIn(tab: Tab) {
  // A page that was never read draws nothing in a hidden window, and so takes no input.
  await tab.reader.snapshot();
  const elsewhere = tab.run.page.replace("127.0.0.1", "localhost");
  const apart = await openApart(tab, elsewhere);
  const near = await openApart(tab, tab.run.page);
  const seen = {
    besideApart: await during(tab, apart),
    besideNear: await during(tab, near),
    besideItself: await during(tab, tab.page),
    afterNone: await after(tab, async () => undefined),
    afterApart: await after(tab, () => actsOn(apart)),
    afterNear: await after(tab, () => actsOn(near)),
    // The page the agent acted on moves to the form's own site before the form leaves.
    afterMoved: await after(tab, async () => {
      await actsOn(apart);
      await apart.loadURL(tab.run.page);
    }),
  };
  await apart.loadURL(elsewhere);
  // The page goes away again, once it could have told the form to leave.
  const afterLeft = await after(tab, async () => {
    await actsOn(apart);
    await apart.loadURL(tab.run.page);
    await apart.loadURL(elsewhere);
  });
  // Nobody can tell which page asked a worker to send, so an act anywhere ends the press for it.
  // Both pages showed the form's site before, so its worker may be theirs.
  await inPage(tab.page, WORKS);
  const workerAfterNone = await byWorkerAfter(tab, async () => undefined);
  const workerAfterNear = await byWorkerAfter(tab, () => agentPresses(near));
  const workerAfterApart = await byWorkerAfter(tab, () => agentPresses(apart));
  for (const each of [near, apart]) each.close();
  return { ...seen, afterLeft, workerAfterNone, workerAfterNear, workerAfterApart };
}

export const actsApartOfTab = (run: Run): Promise<void> => pressesOf(run, actsIn);
