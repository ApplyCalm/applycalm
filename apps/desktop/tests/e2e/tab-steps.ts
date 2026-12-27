// What tab-host.ts runs for steps.e2e.ts: presses the buttons that go to a form's next step on an
// employer's own form, which no playbook knows, and tries the ones that are the person's.
import {
  noteSocket,
  personActs,
  pressOn,
  talksBySocket,
} from "@applycalm/browser-engine/agent-press";
import { dropForms, sendForm } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import { watchReach } from "@applycalm/browser-engine/reach";
import { stillSending } from "@applycalm/browser-engine/send-watch";
import { BrowserWindow, type WebContents } from "electron";
import {
  actOn,
  HOUR_MS,
  inPage,
  openApart,
  personSubmits,
  pressedIn,
  pressesOf,
  pressHeld,
  type Run,
  SENDS_BY_WORKER,
  sitesOf,
  stays,
  type Tab,
  talksAtPress,
  WORKS,
} from "./tab-press.ts";

/** What the page of a press says once it has said two things, or what it said in three seconds. */
const saidIn = (page: WebContents) =>
  inPage(
    page,
    "new Promise((done) => { let left = 150; const look = () => window.pressed.length > 1 || (left -= 1) < 0 ? done(window.pressed.splice(0)) : setTimeout(look, 20); look(); })",
  );
/** The first thing the page of a press says, or nothing in three seconds. */
const saidOnce = (page: WebContents) =>
  inPage(
    page,
    "new Promise((done) => { let left = 150; const look = () => window.pressed.length > 0 || (left -= 1) < 0 ? done(window.pressed.splice(0)) : setTimeout(look, 20); look(); })",
  );
/** Presses `name`, and ends the wait after it, as a press of the person's does. */
async function press(tab: Tab, name: string) {
  const answer = await actOn(tab, { kind: "click", name });
  personActs(tab.page);
  return answer;
}

async function goesOn(tab: Tab) {
  const inputs = async () =>
    Number(await inPage(tab.page, 'document.querySelectorAll("input").length'));
  const had = await inputs();
  const asked: string[] = [];
  const debug = tab.page.debugger;
  const send = debug.sendCommand.bind(debug);
  debug.sendCommand = (method, params, session) => {
    if (method === "Page.setInterceptFileChooserDialog") asked.push(JSON.stringify(params));
    return send(method, params, session);
  };
  const pressed = {
    next: await press(tab, "Next"),
    handled: await press(tab, "Continue"),
    adds: await press(tab, "Add another job"),
    drawn: await press(tab, "Next: Questions"),
    counts: await press(tab, "Next page"),
    chooses: await press(tab, "Add proof"),
    untyped: await press(tab, "Next screen"),
  };
  debug.sendCommand = send;
  return {
    ...pressed,
    held: tab.held.length,
    pressed: await pressedIn(tab.page),
    added: (await inputs()) - had,
    intercepted: asked.some((one) => one.includes("true")),
  };
}

/** Two requests of one press, let go together. */
async function saves(tab: Tab) {
  const answer = await actOn(tab, { kind: "click", name: "Save and continue" });
  const form = tab.held.at(-1);
  const before = await pressedIn(tab.page);
  const sent = sendForm(form?.id ?? "");
  return { answer, sites: sitesOf(tab), before, sent, after: await saidIn(tab.page) };
}

/** A page that stands still until its site answers. */
async function freezes(tab: Tab) {
  const answer = await actOn(tab, { kind: "click", name: "Next question" });
  personActs(tab.page);
  return { answer, sites: sitesOf(tab), pressed: await pressedIn(tab.page) };
}

/** A page that sends thirty requests for one press, all let go at once. */
async function floods(tab: Tab) {
  const answer = await actOn(tab, { kind: "click", name: "Next part" });
  const sent = sendForm(tab.held.at(-1)?.id ?? "");
  return { answer, sites: sitesOf(tab), sent, after: await saidIn(tab.page) };
}

/** A page that tries again once the person handed back, which dropped its first try. */
async function retries(tab: Tab) {
  const answer = await actOn(tab, { kind: "click", name: "Next section" });
  personHandsBack(tab.page);
  dropForms();
  const holds = pressOn(tab.page, Date.now() + HOUR_MS);
  const again = new Promise<void>((done) => tab.waiting.push(done));
  await inPage(tab.page, 'void post("/applications").catch(() => undefined)');
  await again;
  dropForms();
  personActs(tab.page);
  return { answer, sites: sitesOf(tab), holds };
}

/** A page that sends through a window it opened before the press, by its scripts and by a form. */
async function reaches(tab: Tab) {
  await inPage(
    tab.page,
    'new Promise((done) => { window.helper = open("/own-form", "helper"); window.helper.addEventListener("load", () => done(true)); })',
  );
  const seen = {
    script: await pressHeld(tab, "Next step"),
    form: await pressHeld(tab, "Continue in the other window"),
    waits: await pressHeld(tab, "Next topic"),
    pressed: await pressedIn(tab.page),
  };
  await inPage(tab.page, "window.helper.close()");
  return seen;
}

/** A page whose service worker sends for it, at the press and once more after it. */
async function works(tab: Tab) {
  await inPage(tab.page, WORKS);
  const answer = await actOn(tab, { kind: "click", name: "Next stage" });
  const again = await inPage(tab.page, SENDS_BY_WORKER);
  personActs(tab.page);
  return { answer, sites: sitesOf(tab), pressed: await pressedIn(tab.page), again };
}

/** Two requests of the press `name`, of which the second goes on to another site. */
async function moves(tab: Tab, name: string) {
  const answer = await actOn(tab, { kind: "click", name });
  const again = new Promise<void>((done) => tab.waiting.push(done));
  sendForm(tab.held.at(-1)?.id ?? "");
  await again;
  dropForms();
  personActs(tab.page);
  return { answer, sites: sitesOf(tab) };
}

/** A tab of the same site hears of the press and sends, and then opens a socket. */
async function tells(tab: Tab) {
  const other = await openApart(tab, `${tab.run.page}#hears`);
  const sends = await pressHeld(tab, "Next unit");
  personActs(other);
  await openAt(other, "live");
  const live = await actOn(tab, { kind: "click", name: "Next" });
  other.close();
  return { sends, live };
}

/** A page that sends its form over the first socket it opens, for the agent's press or by itself. */
async function talks(tab: Tab) {
  await openAt(tab.page, "");
  await inPage(tab.page, 'document.getElementById("name").value = "Mira Haddad"; null');
  const dropped = await pressHeld(tab, "Next message");
  const stopped = await saidOnce(tab.page);
  const answer = await actOn(tab, { kind: "click", name: "Next message" });
  const before = await pressedIn(tab.page);
  tab.ends.splice(0);
  const sent = sendForm(tab.held.at(-1)?.id ?? "");
  // It may still connect, and the page talks by it all the same.
  const counts = talksBySocket(tab.page);
  const after = await saidOnce(tab.page);
  const line = lineOf(tab);
  // The page can talk by it from now on, so the agent presses nothing more there.
  const later = await press(tab, "Next");
  await openAt(tab.page, "");
  await inPage(tab.page, 'window.talks("itself"); null');
  const itself = await saidOnce(tab.page);
  return {
    dropped,
    stopped,
    answer,
    sites: sitesOf(tab),
    before,
    sent,
    counts,
    after,
    line,
    later,
    itself,
  };
}

/** A socket for another site than the line names, which the person's own press opens again. */
async function hosts(tab: Tab) {
  await openAt(tab.page, "");
  const answer = await actOn(tab, { kind: "click", name: "Next office" });
  const asked = await saidOnce(tab.page);
  const sites = sitesOf(tab);
  await personSubmits(tab.page);
  const heard = await saidOnce(tab.page);
  dropForms();
  personActs(tab.page);
  tab.held.splice(0);
  return { answer, asked, sites, heard };
}

/** How the line of what Send it let go ended, and whether it still counts as on its way. */
const lineOf = ({ ends, page }: Tab) => ({
  ends: ends.splice(0),
  sending: stillSending([page.id]),
});

/** A socket its site refuses, once Send it let it go. */
async function unknown(tab: Tab) {
  await openAt(tab.page, "");
  const answer = await actOn(tab, { kind: "click", name: "Next reply" });
  tab.ends.splice(0);
  sendForm(tab.held.at(-1)?.id ?? "");
  const heard = await saidOnce(tab.page);
  const { ends, sending } = lineOf(tab);
  tab.held.splice(0);
  return { answer, heard, ended: ends.length, sending };
}

/** An answer whose page opens one more socket where it talks already, and the act after it. */
async function keepsOn(tab: Tab) {
  await openAt(tab.page, "");
  await inPage(tab.page, 'window.talks("itself"); null');
  await saidOnce(tab.page);
  const answer = await actOn(tab, { kind: "check", name: "Often" });
  const heard = await saidOnce(tab.page);
  const started = Date.now();
  const next = await actOn(tab, { kind: "type", name: "Full name" });
  // The socket stays open, and an act waits up to 15 seconds for what its page still asks.
  return { answer, heard, next, soon: Date.now() - started < 7000, held: tab.held.length };
}

/** A page of the same site that shows up while the form of a press is read, and talks by a socket. */
async function joins(tab: Tab) {
  await openAt(tab.page, "");
  const window = new BrowserWindow({ show: false });
  await window.loadURL(`${tab.run.page}#joins`);
  let joined = false;
  const mayDrive = () => {
    // The first hold of the press counts by now, so this is the look after the form was read.
    if (joined || !pressOn(tab.page, Date.now())) return;
    joined = true;
    watchReach(window.webContents);
    noteSocket(window.webContents, "wss://orchard-lane.example/live");
  };
  const answer = await actOn(tab, { kind: "click", name: "Next" }, { mayDrive });
  const pressed = await pressedIn(tab.page);
  personActs(tab.page);
  window.destroy();
  return { answer, joined, pressed };
}

/** Three tries of one socket and another one, held for one press, which one Send it lets go. */
async function tries(tab: Tab) {
  await openAt(tab.page, "");
  const answer = await actOn(tab, { kind: "click", name: "Next answer" });
  const asked = await saidOnce(tab.page);
  sendForm(tab.held.at(-1)?.id ?? "");
  const heard = await saidIn(tab.page);
  return {
    answer,
    asked,
    sites: sitesOf(tab),
    heard: Array.isArray(heard) ? heard.map(String).toSorted() : heard,
  };
}

/** A socket that opens as the agent's press is to come. */
async function late(tab: Tab) {
  await openAt(tab.page, "");
  await talksAtPress(tab);
  return { answer: await press(tab, "Next"), pressed: await pressedIn(tab.page) };
}

/** A worker of another site, in a tab of its own, sends while this tab's try waits. */
async function elsewhere(tab: Tab) {
  const other = await openApart(tab, tab.run.page.replace("127.0.0.1", "localhost"));
  await inPage(other, WORKS);
  const answer = await actOn(tab, { kind: "click", name: "Next stage" });
  const sent = await inPage(other, SENDS_BY_WORKER);
  other.close();
  personActs(tab.page);
  return { answer, sent };
}

/** A draft and the form its page then sends, let go together. */
async function drafts(tab: Tab) {
  // The draft is held first and the form after it, which can be once the press has ended.
  const both = new Promise<void>((done) => tab.waiting.push(() => tab.waiting.push(done)));
  const answer = await actOn(tab, { kind: "click", name: "Save and proceed" });
  await both;
  const landed = new Promise<void>((done) => tab.page.once("did-frame-navigate", () => done()));
  const sent = sendForm(tab.held.at(-1)?.id ?? "");
  await landed;
  return { answer, sites: sitesOf(tab), sent };
}

/** The person gives the tab another job, and moves it themselves, with a try left unanswered. */
async function goesElsewhere(tab: Tab) {
  const holds = () => pressOn(tab.page, Date.now() + HOUR_MS);
  await actOn(tab, { kind: "click", name: "Next section" });
  const held = holds();
  // The agent opens the same job again, as in a turn about its letter, and then another job.
  await navigateTab(tab.page, tab.reader, tab.run.page, { kind: "job-link" });
  const again = holds();
  await navigateTab(tab.page, tab.reader, `${tab.run.page}?job=2`, { kind: "job-link" });
  dropForms();
  const anew = holds();
  tab.held.splice(0);
  personActs(tab.page);
  return { held, again, anew };
}

async function refused(tab: Tab) {
  const click = (name: string) => actOn(tab, { kind: "click", name });
  return {
    submit: await click("Submit application"),
    google: await click("Continue with Google"),
    file: await click("Add file"),
    link: await click("Continue reading"),
    reset: await click("Add"),
    unconfirmed: await actOn(tab, { kind: "click", name: "Next" }, { confirmedSites: [] }),
  };
}

async function answers(tab: Tab) {
  const saved = await actOn(tab, { kind: "check", name: "Yes" });
  const held = tab.held.length;
  const sends = await actOn(tab, { kind: "check", name: "No" });
  const sites = sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return { saved, held, sends, sites };
}

/** An answer its page saves to a site that never replies, and a turn that stops meanwhile. */
async function stops(tab: Tab) {
  await inPage(tab.page, 'void post("/silent").catch(() => undefined)');
  const turn = new AbortController();
  const answer = actOn(tab, { kind: "check", name: "Maybe" }, { ended: turn.signal });
  await inPage(
    tab.page,
    `new Promise((done) => { const button = document.querySelector('[data-to="/silent"]'); new MutationObserver(() => done(true)).observe(button, { attributes: true }); })`,
  );
  const started = Date.now();
  turn.abort();
  await answer.catch(() => undefined);
  personActs(tab.page);
  return { soon: Date.now() - started < 1000, held: tab.held.length };
}

/** The person's own click on the page's Submit, just after a press of the agent's. */
async function person(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next" });
  await inPage(
    tab.page,
    "window.answered = new Promise((done) => { const real = fetch; window.fetch = (...all) => real(...all).then((one) => (done(one.status), one)); }); null",
  );
  await personSubmits(tab.page);
  await inPage(tab.page, "window.answered");
  return { held: tab.held.length };
}

async function typed(tab: Tab) {
  await actOn(tab, { kind: "click", name: "Next" });
  const started = Date.now();
  const answer = await actOn(tab, { kind: "type", name: "Full name" });
  return { answer, waited: Date.now() - started > 3000 };
}

async function stepsIn(tab: Tab) {
  const seen = {
    goesOn: await goesOn(tab),
    stops: await stops(tab),
    saves: await saves(tab),
    asks: await pressHeld(tab, "Proceed"),
    retries: await retries(tab),
    opens: await pressHeld(tab, "Add education"),
    freezes: await freezes(tab),
    floods: await floods(tab),
    reaches: await reaches(tab),
    works: await works(tab),
    tells: await tells(tab),
    elsewhere: await elsewhere(tab),
    moves: await moves(tab, "Next chapter"),
    spreads: await moves(tab, "Next subject"),
    drafts: await drafts(tab),
    posts: await stays(tab, "Continue application"),
    carries: await stays(tab, "Continue to questions"),
    turned: await stays(tab, "Continue to details"),
    refused: await refused(tab),
    answers: await answers(tab),
    person: await person(tab),
    typed: await typed(tab),
  };
  const talked = {
    ...(await talks(tab)),
    hosts: await hosts(tab),
    tries: await tries(tab),
    unknown: await unknown(tab),
    keepsOn: await keepsOn(tab),
    joins: await joins(tab),
    late: await late(tab),
  };
  const live = await nextAt(tab, "live");
  const hosted = await nextAt(tab, "hosted");
  const quiet = await nextAt(tab, "");
  const refusals = { ...seen.refused, live, hosted, quiet };
  return { ...seen, talks: talked, refused: refusals, goesElsewhere: await goesElsewhere(tab) };
}

/** Opens `page` anew at `hash`, where it may open a socket as it loads. */
async function openAt(page: WebContents, hash: string) {
  await inPage(page, `location.hash = "${hash}"; location.reload()`);
  await new Promise<void>((done) => page.once("did-stop-loading", () => done()));
}

/** Presses Next on the page opened anew at `hash`. */
async function nextAt(tab: Tab, hash: string) {
  await openAt(tab.page, hash);
  return press(tab, "Next");
}

export const stepsOfTab = (run: Run): Promise<void> => pressesOf(run, stepsIn);
