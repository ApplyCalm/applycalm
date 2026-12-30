// What tab-host.ts runs for acts-apart.e2e.ts: the person submits a form in one tab while the agent
// acts in another one, whose scripts reach the form or not (ARCHITECTURE §4.4).
import { once } from "node:events";
import { agentPressed, personActs } from "@applycalm/browser-engine/agent-press";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { dropForms } from "@applycalm/browser-engine/held";
import { agentMoves, pressOnOk } from "@applycalm/browser-engine/presses";
import { openPages } from "@applycalm/browser-engine/reach";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import {
  actOn,
  inPage,
  openApart,
  openFrom,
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

/** The person submits while an act of the agent's runs on `other`, until the form left or waits. */
async function during(tab: Tab, other: WebContents) {
  const act = Promise.withResolvers<void>();
  const acting = agentMoves(other, () => act.promise);
  const end = await endOf(tab, () => presses(tab.page));
  act.resolve();
  await acting;
  return end;
}

/** The person's press on Submit, which the page hears and only gets its form ready on. */
async function readies(page: WebContents) {
  await inPage(
    page,
    "window.later = true; window.readied = new Promise((done) => { window.ready = done; }); null",
  );
  await presses(page);
  await inPage(page, "window.readied");
}

/** The person presses, `acts` follows, and only then the page sends its form. */
async function after(tab: Tab, acts: () => Promise<unknown>) {
  const { page } = tab;
  await readies(page);
  await acts();
  const end = await endOf(tab, () => inPage(page, "window.sends(); null"));
  await inPage(page, "window.later = false");
  return end;
}

/** The person presses, `acts` follows, and then the site's worker sends for the page. */
async function byWorkerAfter(tab: Tab, acts: () => Promise<unknown>) {
  const { page } = tab;
  await readies(page);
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

/** The person's page opened a tab of another site, that one a third, and the one between closed. */
async function afterOrphaned(tab: Tab) {
  const [between, third] = ["localhost", "jobs.orchard.example"].map((host) =>
    tab.run.page.replace("127.0.0.1", host),
  );
  const opened = await openFrom(tab.page, between);
  const last = await openFrom(opened, third);
  const closed = once(opened, "destroyed");
  opened.close();
  await closed;
  const end = await after(tab, () => actsOn(last));
  last.close();
  return end;
}

/** A page of the form's site opened an empty one, which keeps that site, and went elsewhere. */
async function afterBlank(tab: Tab) {
  const near = await openApart(tab, tab.run.page);
  const empty = await openFrom(near, "about:blank");
  await near.loadURL(tab.run.page.replace("127.0.0.1", "localhost"));
  const end = await after(tab, () => actsOn(empty));
  for (const each of [near, empty]) each.close();
  return end;
}

/**
 * The pages of two employers hold the same application system in a frame. `afterAround`: the agent
 * acted on the page around it alone. `afterInside`: then in the frame, whose site both pages show.
 */
async function afterFramed(tab: Tab) {
  const other = await openApart(tab, tab.run.page.replace("127.0.0.1", "localhost"));
  const inside = tab.run.page.replace("127.0.0.1", "apply.orchard.example").concat("-inside");
  allowLocalSites([tab.run.page, other.getURL(), inside].map((address) => new URL(address).origin));
  for (const page of [tab.page, other])
    await inPage(page, `window.holds(${JSON.stringify(inside)})`);
  // The first tab's reader holds the debugger of each tab its page opened.
  await tab.reader.close();
  const reader = pageReaderFor(other);
  const theirs = { ...tab, page: other, reader };
  const types = async () => {
    const answer = await actOn(
      theirs,
      { kind: "type", name: "City" },
      { confirmedSites: [inside] },
    );
    if (!("acted" in answer)) throw new Error(JSON.stringify(answer));
  };
  const afterAround = await after(tab, () => actsOn(other));
  const afterInside = await after(tab, types);
  await reader.close();
  other.close();
  return { afterAround, afterInside };
}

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
  // It moves there while the form's page asks the person a question, which they then say OK to.
  const afterAsked = await after(tab, async () => {
    await actsOn(apart);
    const ok = pressOnOk(tab.page, Date.now);
    await apart.loadURL(tab.run.page);
    ok();
  });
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
  // The person's OK to a question the page asked before the act is a press after it.
  const workerAfterOk = await byWorkerAfter(tab, async () => {
    const ok = pressOnOk(tab.page, Date.now);
    await agentPresses(apart);
    ok();
  });
  for (const each of [near, apart]) each.close();
  const framed = await afterFramed(tab);
  const [afterOrphan, afterEmpty] = [await afterOrphaned(tab), await afterBlank(tab)];
  const byWorker = { workerAfterNone, workerAfterNear, workerAfterApart, workerAfterOk };
  return { ...seen, afterAsked, afterLeft, ...byWorker, ...framed, afterOrphan, afterEmpty };
}

export const actsApartOfTab = (run: Run): Promise<void> => pressesOf(run, actsIn);
