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

/** Send it for an application its page sent on both sides of a draft. */
async function sendsBetween(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next page" });
  await triesAll(tab.page);
  const ended = nextEnd(tab);
  sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  await settles(tab.page);
  personActs(tab.page);
  return { sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** Send it for two files its page sent apart, whose requests differ only in what the files hold. */
async function sendsAlike(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next part" });
  await triesAll(tab.page);
  const ended = nextEnd(tab);
  sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  await settles(tab.page);
  personActs(tab.page);
  return { sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** The person presses Submit, which sends what waits for Send it, and then Send it as well. */
async function submitsOnce(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next section" });
  await triesAll(tab.page);
  const first = tab.held.at(-1)?.id ?? "";
  const draft = new Promise<void>((done) => tab.waiting.push(done));
  const ended = nextEnd(tab);
  const noted = Promise.withResolvers<void>();
  tab.letGo.noted = noted.promise;
  await personSubmits(tab.page);
  await draft;
  await settles(tab.page);
  // The form leaves only once a note says that it goes, so an app that stops now never says unsent.
  const early = tab.ends.length;
  noted.resolve();
  await ended;
  await settles(tab.page);
  // What the page sends next goes on their Submit, though its draft still waits.
  await inPage(
    tab.page,
    `void fetch(location.origin.replace("127.0.0.1", "localhost") + "/receipt", { method: "POST", mode: "no-cors" }).catch(() => null); null`,
  );
  await settles(tab.page);
  const again = sendForm(first);
  dropForms();
  personActs(tab.page);
  return {
    early,
    letGo: tab.letGo.count,
    again,
    sites: sitesOf(tab).length,
    ends: tab.ends.splice(0),
  };
}

/**
 * The person's own press of Submit once its page does `submits`, which gives when the site answered,
 * and what is left on the line.
 */
async function submitsAs(tab: Tab, submits: string) {
  const asks = (script: string) => tab.page.mainFrame.executeJavaScript(script);
  await asks(
    `window.answered = new Promise((done) => { window.submits = () => done((${submits})()); }); null`,
  );
  const ended = nextEnd(tab);
  await personSubmits(tab.page);
  await asks("window.answered.then(() => null)");
  // Nothing is left to send, and a line that still waits ends here.
  const again = sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  dropForms();
  personActs(tab.page);
  return { again, sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** The browser's own form on the person's Submit, while a script's try of the same waits. */
async function submitsForm(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next room" });
  return submitsAs(tab, "window.sendsForm");
}

/** A script's form on the person's Submit, while the browser's own one of the same waits. */
async function submitsOver(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next topic" });
  await tab.page.mainFrame.executeJavaScript("window.tried.then(() => null)");
  return submitsAs(tab, "window.posts");
}

/** The person's Submit, while what the page tells another site waits for a yes of its own. */
async function submitsApart(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next floor" });
  await settles(tab.page);
  const apart = new Promise<void>((done) => tab.waiting.push(done));
  await inPage(tab.page, "window.submits = applies; null");
  const ended = nextEnd(tab);
  await personSubmits(tab.page);
  await Promise.all([ended, apart]);
  // The page tries the other site again while the person's press still counts for it.
  await inPage(tab.page, "window.tells(); null");
  await settles(tab.page);
  dropForms();
  personActs(tab.page);
  return { sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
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

/** Send it for a form and the draft before it, of which the site leaves the draft unanswered. */
async function tellsOfForm(tab: Tab) {
  // The draft is held first and the form after it, which can be once the press has ended.
  const both = new Promise<void>((done) => tab.waiting.push(() => tab.waiting.push(done)));
  const ended = nextEnd(tab);
  await actOn(tab, { kind: "click", name: "Next chapter" });
  await both;
  sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  await settles(tab.page);
  personActs(tab.page);
  return { sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/**
 * The agent's press of the button `name`, whose page sends in several ways. Ends once its tab held
 * as many `lines` as the page sends forms and first tries, and all it sent by then.
 */
async function pressesNamed(tab: Tab, name: string, lines: number) {
  const { promise: shows, resolve } = Promise.withResolvers<void>();
  let left = lines;
  const counts = () => {
    left -= 1;
    if (left === 0) resolve();
    else tab.waiting.push(counts);
  };
  tab.waiting.push(counts);
  await actOn(tab, { kind: "click", name });
  await shows;
  // No line tells of a try held with another. What the page asks after them is answered once they are.
  await tab.page.mainFrame.executeJavaScript('fetch("/links").then(() => null)');
}

/** Send it for what the page sent as the agent pressed `name`. */
async function sendsNamed(tab: Tab, name: string, lines: number) {
  await pressesNamed(tab, name, lines);
  const ended = nextEnd(tab);
  sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  await settles(tab.page);
  personActs(tab.page);
  return { sites: sitesOf(tab).length, ends: tab.ends.splice(0) };
}

/** The person's own press, which `submits`, while what the agent's press of `name` led to waits. */
async function submitsNamed(tab: Tab, name: string, submits: string) {
  await pressesNamed(tab, name, 1);
  return submitsAs(tab, submits);
}

/** Send it for a form that a script of its page then sent too, whose frame must stop loading. */
async function endsLoad(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next topic" });
  // Electron asks a page nothing while a load of it waits, but its own frame answers.
  const asks = (script: string) => tab.page.mainFrame.executeJavaScript(script);
  await asks('window.tried.then(() => fetch("/links")).then(() => null)');
  const ended = nextEnd(tab);
  sendForm(tab.held.at(-1)?.id ?? "");
  await ended;
  // A load left waiting would keep the tab loading for ever.
  if (tab.page.isLoading())
    await new Promise<void>((done) => tab.page.once("did-stop-loading", () => done()));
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
    sendsBetween: await sendsBetween(tab),
    sendsAlike: await sendsAlike(tab),
    submitsOnce: await submitsOnce(tab),
    submitsForm: await submitsForm(tab),
    submitsOver: await submitsOver(tab),
    submitsApart: await submitsApart(tab),
    tellsOfBoth: await tellsOfBoth(tab),
    tellsOfForm: await tellsOfForm(tab),
    sendsCopies: await sendsNamed(tab, "Next subject", 2),
    sendsOthers: await sendsNamed(tab, "Next garden", 2),
    sendsScripts: await sendsNamed(tab, "Next river", 1),
    sendsBreaks: await sendsNamed(tab, "Next hall", 2),
    sendsTalks: await sendsNamed(tab, "Next gate", 1),
    submitsButton: await submitsNamed(tab, "Next bridge", "window.sendsNamed"),
    savesTurned: await submitsNamed(tab, "Next oven", "window.savesTurned"),
    savesKept: await submitsNamed(tab, "Next harvest", "window.savesKept"),
    endsLoad: await endsLoad(tab),
    tellsOfWorker: await tellsOfWorker(tab),
    opensNoDialog: await opensNoDialog(tab),
  };
}

export const gapsOfTab = (run: Run): Promise<void> => pressesOf(run, gapsIn);
