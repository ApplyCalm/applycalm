// What tab-host.ts runs for steps.e2e.ts: presses the buttons that go to a form's next step on an
// employer's own form, which no playbook knows, and tries the ones that are the person's.
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { personActs, pressOn } from "@applycalm/browser-engine/agent-press";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms, type HeldForm, sendForm } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { app, BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 1200 };

interface Run {
  readonly page: string;
  readonly result: string;
}

/** The tab, the reader on it, the forms its line held since the last look, and the run. */
interface Tab {
  readonly page: WebContents;
  readonly reader: PageReader;
  readonly held: HeldForm[];
  /** What waits for the next form the tab holds. */
  readonly waiting: (() => void)[];
  readonly run: Run;
}

type Named = { readonly kind: "click" | "check" | "type"; readonly name: string };

async function actOn({ reader, run }: Tab, { kind, name }: Named, more: Partial<ActScope> = {}) {
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = found.find(([, seen]) => seen.name === name)?.[0] ?? "";
  const ended = new AbortController().signal;
  const scope = { folder: dirname(run.result), confirmedSites: [run.page], ended, ...more };
  const act: Act =
    kind === "check"
      ? { kind, ref, checked: true }
      : kind === "type"
        ? { kind, ref, text: "Mira Haddad" }
        : { kind, ref };
  return actTab(reader, scope, act);
}

const inPage = async (page: WebContents, script: string): Promise<unknown> =>
  page.executeJavaScript(script);
const pressedIn = (page: WebContents) => inPage(page, "window.pressed.splice(0)");
/** What the page of a press says once it has said two things, or what it said in three seconds. */
const saidIn = (page: WebContents) =>
  inPage(
    page,
    "new Promise((done) => { let left = 150; const look = () => window.pressed.length > 1 || (left -= 1) < 0 ? done(window.pressed.splice(0)) : setTimeout(look, 20); look(); })",
  );
const sitesOf = ({ held }: Tab) => held.splice(0).map(({ site }) => site);

/** Presses `name`, and ends the wait after it, as a press of the person's does. */
async function press(tab: Tab, name: string) {
  const answer = await actOn(tab, { kind: "click", name });
  personActs(tab.page);
  return answer;
}

/** Presses `name`, whose page sends, and drops what is held. */
async function pressHeld(tab: Tab, name: string) {
  const answer = await actOn(tab, { kind: "click", name });
  const sites = sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return { answer, sites };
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

const HOUR_MS = 60 * 60_000;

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

// Gives a page its service worker, and sends through it.
const WORKS =
  'new Promise((done) => { navigator.serviceWorker.addEventListener("controllerchange", () => done(true)); void navigator.serviceWorker.register("/steps-worker.js"); })';
const SENDS_BY_WORKER =
  'fetch("/applications?by=worker", { method: "POST" }).then(() => "sent", () => "stopped")';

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

/** Opens `address` in a tab that no script of `tab` can reach. */
async function openApart(tab: Tab, address: string): Promise<WebContents> {
  const opened = new Promise<WebContents>((done) => {
    app.once("web-contents-created", (_event, made) =>
      made.once("did-finish-load", () => done(made)),
    );
  });
  await inPage(tab.page, `open(${JSON.stringify(address)}, "", "noopener"); null`);
  return opened;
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
  await navigateTab(tab.page, tab.reader, tab.run.page, { kind: "job-link" });
  dropForms();
  const anew = holds();
  tab.held.splice(0);
  return { held, anew };
}

/** A form its page sends itself, held so the page stays. */
async function stays(tab: Tab, name: string) {
  const held = await pressHeld(tab, name);
  return { ...held, stays: tab.page.getURL() === tab.run.page };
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
  const at = await inPage(
    tab.page,
    `(() => { const { x, y } = document.querySelector(".sends").getBoundingClientRect(); window.answered = new Promise((done) => { const real = fetch; window.fetch = (...all) => real(...all).then((one) => (done(one.status), one)); }); return [Math.round(x) + 5, Math.round(y) + 5]; })()`,
  );
  const [x, y] = Array.isArray(at) ? at.map(Number) : [];
  if (x === undefined || y === undefined) throw new Error("The page shows no Submit");
  const click = { x, y, button: "left", clickCount: 1 } as const;
  tab.page.sendInputEvent({ type: "mouseDown", ...click });
  tab.page.sendInputEvent({ type: "mouseUp", ...click });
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
  const live = await nextAt(tab, "live");
  const hosted = await nextAt(tab, "hosted");
  const quiet = await nextAt(tab, "");
  const refusals = { ...seen.refused, live, hosted, quiet };
  return { ...seen, refused: refusals, goesElsewhere: await goesElsewhere(tab) };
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

export async function stepsOfTab(run: Run): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const held: HeldForm[] = [];
  const waiting: (() => void)[] = [];
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    forms: {
      takes: () => true,
      held: (form) => {
        held.push(form);
        for (const each of waiting.splice(0)) each();
      },
      ended: () => undefined,
    },
  });
  place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  try {
    await navigateTab(page, reader, run.page, { kind: "job-link" });
    writeFileSync(run.result, JSON.stringify(await stepsIn({ page, reader, held, waiting, run })));
  } finally {
    await reader.close();
    window.destroy();
  }
}
