// What tab-host.ts runs for hold-gaps.e2e.ts: a page that tries each way a form could once leave
// without the person's own press (ARCHITECTURE §4.4).
import { once } from "node:events";
import { personActs } from "@applycalm/browser-engine/agent-press";
import { dropForms, sendForm } from "@applycalm/browser-engine/held";
import type { WebContents } from "electron";
import {
  actOn,
  inPage,
  personSubmits,
  pressesOf,
  type Run,
  SENDS_BY_WORKER,
  sitesOf,
  type Tab,
  WORKS,
} from "./tab-press.ts";

/** Sends Enter to `page` as the keyboard does, or going down again as a held key does. */
async function enters(page: WebContents, held: boolean) {
  const noted = once(page, "before-input-event");
  page.sendInputEvent({
    type: "keyDown",
    keyCode: "Enter",
    ...(held ? { modifiers: ["isautorepeat"] } : {}),
  });
  page.sendInputEvent({ type: "char", keyCode: "Enter" });
  page.sendInputEvent({ type: "keyUp", keyCode: "Enter" });
  await noted;
}

/**
 * Enter held since a button outside the page gave the page the keyboard, and then pressed in it:
 * every key the page heard, and the forms its tab held.
 */
async function holdsKey(tab: Tab) {
  const { page } = tab;
  // A page that was never read draws nothing in a hidden window, and so takes no input.
  await tab.reader.snapshot();
  await inPage(page, 'document.getElementById("name").focus()');
  await enters(page, true);
  const sent = new Promise<void>((done) => page.once("did-frame-navigate", () => done()));
  await enters(page, false);
  await sent;
  return { keys: await inPage(page, "window.keys.splice(0)"), sites: sitesOf(tab) };
}

/** What the page asks of its site is answered once what it sent before has left. */
const settles = (page: WebContents) => inPage(page, 'fetch("/links").then(() => null)');

/** The next line of the tab to end, as its site answers or a drop ends it. */
const nextEnd = (tab: Tab) => new Promise<void>((done) => tab.ending.push(done));

/** The page has sent its form again as often as it does. */
async function triesAll(page: WebContents) {
  await inPage(page, "window.tried.then(() => null)");
  await settles(page);
}

/** Send it for a request its page sent three times, beside a draft of its own. */
async function sendsOnce(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next section" });
  await triesAll(tab.page);
  const ended = nextEnd(tab);
  const sent = sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  await settles(tab.page);
  personActs(tab.page);
  return { sent, sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** The person presses Submit, which sends what waits for Send it, and then Send it as well. */
async function submitsOnce(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next section" });
  await triesAll(tab.page);
  const first = tab.held.at(-1)?.id ?? "";
  const draft = new Promise<void>((done) => tab.waiting.push(done));
  const ended = nextEnd(tab);
  await personSubmits(tab.page);
  await Promise.all([draft, ended]);
  await settles(tab.page);
  const again = sendForm(first);
  dropForms();
  personActs(tab.page);
  return { again, sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** Send it for two requests, of which the site leaves one without an answer. */
async function tellsOfBoth(tab: Tab) {
  const ended = nextEnd(tab);
  await actOn(tab, { kind: "click", name: "Next unit" });
  sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  personActs(tab.page);
  return { sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** A worker that sends for its page only after the agent's press ended, and the acts after that. */
async function tellsOfWorker(tab: Tab) {
  await inPage(tab.page, WORKS);
  const act = () => actOn(tab, { kind: "type", name: "Full name" });
  const pressed = await actOn(tab, { kind: "click", name: "Next stage" });
  const worker = await inPage(tab.page, SENDS_BY_WORKER);
  const acts = [await act(), await act()];
  // The person's own press answers it, so no act tells of it after that.
  await actOn(tab, { kind: "click", name: "Next stage" });
  await inPage(tab.page, SENDS_BY_WORKER);
  personActs(tab.page);
  acts.push(await act());
  return { pressed, worker, acts, sites: sitesOf(tab) };
}

/** An answer whose page asks for a file: whether the act kept this computer's dialog shut for it. */
async function opensNoDialog(tab: Tab) {
  const debug = tab.page.debugger;
  // No dialog opens over the person's windows here, also when the act forgets to say so itself.
  await debug.sendCommand("Page.setInterceptFileChooserDialog", { enabled: true });
  const told: unknown[] = [];
  const send = debug.sendCommand.bind(debug);
  debug.sendCommand = (method, params, session) => {
    if (method === "Page.setInterceptFileChooserDialog") told.push(params?.enabled);
    return send(method, params, session);
  };
  const answer = await actOn(tab, { kind: "check", name: "Yes" });
  debug.sendCommand = send;
  personActs(tab.page);
  return { answer, told };
}

async function gapsIn(tab: Tab) {
  return {
    holdsKey: await holdsKey(tab),
    sendsOnce: await sendsOnce(tab),
    submitsOnce: await submitsOnce(tab),
    tellsOfBoth: await tellsOfBoth(tab),
    tellsOfWorker: await tellsOfWorker(tab),
    opensNoDialog: await opensNoDialog(tab),
  };
}

export const gapsOfTab = (run: Run): Promise<void> => pressesOf(run, gapsIn);
