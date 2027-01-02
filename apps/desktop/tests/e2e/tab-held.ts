// What tab-host.ts runs for held.e2e.ts: forms a page sends with no press of the person's, held
// for Send it (ARCHITECTURE §4.4). Its forms reach the form server on purpose, so it runs apart
// from tab-run.ts, whose tests find no form sent. It writes what it saw to the file the test names.
import { EventEmitter, once } from "node:events";
import { writeFileSync } from "node:fs";
import { actTab } from "@applycalm/browser-engine/act";
import { dropForms, type FormEnd, type HeldForm, sendForm } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { frameIdOf } from "@applycalm/browser-engine/frames";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { movedBackToHttp } from "./tab-held-moves.ts";
import { refOf } from "./tab-press.ts";
import { endsInTime, waitsFor } from "./tab-waits.ts";
import { app, BrowserWindow, type WebContents, type WebFrameMain } from "electron";

const SIZE = { width: 1000, height: 800 };
const SENDS = 'document.querySelector("form").requestSubmit()';
// Chooses March in the page's list, which sends its form.
const MARCH_SENT = `document.getElementById("start").value = "March"; ${SENDS}`;

// Ends once a page, or a frame, has loaded with the pages of its own frames.
const LOADED =
  'new Promise((done) => document.readyState === "complete" ? done(true) : addEventListener("load", () => done(true)))';

/** What the form watch heard. It emits "held" and "ended" as it hears each. */
interface Heard {
  readonly held: HeldForm[];
  /** The id of the form each held form replaced, by the held form's id. */
  readonly replaced: Map<string, string | undefined>;
  /** How each form ended, as the engine tells it. */
  readonly ended: { readonly id: string; readonly end: FormEnd }[];
  readonly events: EventEmitter;
  /** A page the person presses in once the guard has refused a form, before it is held. */
  pressAfterRefusal?: WebContents | undefined;
  /** How many more times a line can show a form. Without it, a line always can. */
  linesLeft?: number | undefined;
}

/** The tab the runs below act in, the reader on it, the form server's address, and the watch. */
interface Tab {
  readonly page: WebContents;
  readonly reader: PageReader;
  readonly server: string;
  readonly heard: Heard;
}

/** The next form the watch hears held. */
async function nextHeld(heard: Heard): Promise<HeldForm> {
  const [form]: unknown[] = await waitsFor("a form to be held", once(heard.events, "held"));
  const found = heard.held.find((each) => each === form);
  if (found === undefined) throw new Error("The watch heard a form it never kept");
  return found;
}

/** How the form `id` ended, once the watch hears that it ended. */
async function endOf(heard: Heard, id: string): Promise<FormEnd> {
  for (;;) {
    const seen = heard.ended.find((each) => each.id === id);
    if (seen !== undefined) return seen.end;
    await waitsFor("a form to end", once(heard.events, "ended"));
  }
}

async function openPage(tab: Tab, path: string): Promise<void> {
  const address = new URL(path, tab.server).href;
  await waitsFor(
    `${path} to open`,
    navigateTab(tab.page, tab.reader, address, { kind: "job-link" }),
  );
  // The page's load waits for its frames' own pages.
  await waitsFor(`${path} to load`, tab.page.mainFrame.executeJavaScript(LOADED));
}

/** Chooses `option` in the page's list, as the agent, and how long the act took to answer. */
async function choose(tab: Tab, option: string) {
  const ref = await refOf(tab.reader, "combobox", "Start date");
  const scope = { folder: "", confirmedSites: [tab.server], ended: new AbortController().signal };
  const started = Date.now();
  const acting = actTab(tab.reader, scope, { kind: "select", ref, option });
  const answer = await waitsFor(`the agent's choice of ${option}`, acting);
  return { answer, actMs: Date.now() - started };
}

/** What `page` shows once its load ends after `send`. */
async function afterLoad(page: WebContents, send: () => boolean) {
  const stopped = once(page, "did-stop-loading");
  const sent = send();
  await waitsFor("the page to stop loading", stopped);
  const title: unknown = await page.mainFrame.executeJavaScript("document.title");
  return { sent, title };
}

/** What a tab has committed while the form that opened it is held. */
const committed = (page: WebContents) => ({
  url: page.getURL(),
  entries: page.navigationHistory.length(),
});

/** A choice whose page sends its form in its own window: held, then sent on Send it. */
async function sameWindow(tab: Tab) {
  await openPage(tab, "/choice-posts-here");
  const held = nextHeld(tab.heard);
  const chose = await choose(tab, "March");
  const form = await held;
  const heldTitle: unknown = await tab.page.mainFrame.executeJavaScript("document.title");
  const loaded = await afterLoad(tab.page, () => sendForm(form.id));
  return { ...chose, heldTitle, ...loaded, ended: await endOf(tab.heard, form.id) };
}

/** The same choice, its form then dropped, as Hand back does: the page keeps it, and reads. */
async function dropped(tab: Tab) {
  await openPage(tab, "/choice-posts-here");
  const held = nextHeld(tab.heard);
  await choose(tab, "March");
  const form = await held;
  dropForms();
  const value: unknown = await tab.page.mainFrame.executeJavaScript(
    'document.getElementById("start").value',
  );
  const read = await tab.reader.snapshot();
  return {
    value,
    path: new URL(tab.page.getURL()).pathname,
    read: "read" in read,
    ended: await endOf(tab.heard, form.id),
  };
}

/** A choice whose page sends its form to a new window, and the tab that opens with it held. */
async function opening(tab: Tab) {
  await openPage(tab, "/choice-posts");
  const made = new Promise<WebContents>((resolve) => {
    app.once("web-contents-created", (_event, opened) => resolve(opened));
  });
  const held = nextHeld(tab.heard);
  const chose = await choose(tab, "March");
  const opened = await waitsFor("the new window's tab", made);
  const form = await held;
  return { chose, opened, form, committed: committed(opened) };
}

/**
 * Sends the form of the choice page to the window its list names `target`, to the address it
 * names `action` when one is given, and gives the tab it opens.
 */
async function sendToNewWindow(tab: Tab, target: string, action?: string): Promise<WebContents> {
  const asked = new URLSearchParams(action === undefined ? { target } : { target, to: action });
  await openPage(tab, `/choice-posts?${asked}`);
  const made = new Promise<WebContents>((resolve) => {
    app.once("web-contents-created", (_event, opened) => resolve(opened));
  });
  await tab.page.mainFrame.executeJavaScript(MARCH_SENT);
  return waitsFor("the new window's tab", made);
}

/**
 * A page sends its form to a new window with no press, and the person presses in that page before
 * the new window's request reaches the guard: whether the form was held, or reached the site.
 */
async function pressedAfterOpen(tab: Tab) {
  tab.heard.pressAfterRefusal = tab.page;
  const held = nextHeld(tab.heard).then(() => "held");
  const opened = await sendToNewWindow(tab, "blank");
  const loaded = once(opened, "did-finish-load").then(async (): Promise<unknown> =>
    opened.mainFrame.executeJavaScript("document.title"),
  );
  const end = await waitsFor("the form to be held or sent", Promise.race([held, loaded]));
  dropForms();
  return { end };
}

/**
 * A tab opens with a form that a line can show as it opens, and none by the time its request
 * comes, so the form is cancelled. A tab that stays sends no event, so the run waits for it to
 * close, and how many lines were asked for tells that the form was cancelled.
 */
async function cancelledAtOpening(tab: Tab) {
  tab.heard.linesLeft = 1;
  // The tab can close before the script that sent its form answers, so its close is heard from the start.
  const closed = new Promise<void>((resolve) => {
    app.once("web-contents-created", (_event, made) => made.once("destroyed", resolve));
  });
  const opened = await sendToNewWindow(tab, "blank");
  await waitsFor("the new tab to close", closed);
  const { linesLeft } = tab.heard;
  tab.heard.linesLeft = undefined;
  return { closed: opened.isDestroyed(), linesLeft };
}

/** A form sent to a window of a name no tab has opens a tab that holds it, then dropped. */
async function namedDropped(tab: Tab) {
  const held = nextHeld(tab.heard);
  const opened = await sendToNewWindow(tab, "orchard");
  await held;
  const closed = once(opened, "destroyed").then(() => "closed");
  const stopped = once(opened, "did-stop-loading").then(() => "stopped");
  dropForms();
  return { end: await waitsFor("the new tab to close or stop", Promise.race([closed, stopped])) };
}

/**
 * With every tab taken, the agent's choice sends its form to a new window, and so does its next one.
 * Gives how many tabs opened for the two, whether a window without a form still gets one, and how
 * the first form ended on Send it.
 */
async function atLimit(tab: Tab) {
  await openPage(tab, "/choice-posts");
  const inPage = (script: string) => tab.page.mainFrame.executeJavaScript(script, true);
  await inPage('for (let i = 0; i < 12; i += 1) open("/account")');
  const made: WebContents[] = [];
  const opens = (_event: unknown, page: WebContents) => void made.push(page);
  app.on("web-contents-created", opens);
  const held = nextHeld(tab.heard);
  const { answer } = await choose(tab, "March");
  const [opened] = made;
  if (opened === undefined) return { answer, tabs: 0 };
  const form = await held;
  const again = await choose(tab, "January");
  const window: unknown = await inPage('open("/account") !== null');
  app.off("web-contents-created", opens);
  const { title } = await afterLoad(opened, () => sendForm(form.id));
  const ended = await endOf(tab.heard, form.id);
  return { answer, again: again.answer, tabs: made.length, window, title, ended };
}

/** The new window's tab, sent on Send it. */
async function newWindow(tab: Tab) {
  const { chose, opened, form, committed: before } = await opening(tab);
  const loaded = await afterLoad(opened, () => sendForm(form.id));
  return { ...chose, committed: before, ...loaded, ended: await endOf(tab.heard, form.id) };
}

/** The new window's tab, its form dropped: whether it closed or only stopped loading. */
async function newWindowDropped(tab: Tab) {
  const { opened, form, committed: before } = await opening(tab);
  const closed = once(opened, "destroyed").then(() => "closed");
  const stopped = once(opened, "did-fail-provisional-load").then(() => "stopped");
  dropForms();
  const end = await waitsFor("the new tab to close or stop", Promise.race([closed, stopped]));
  return { committed: before, end, ended: await endOf(tab.heard, form.id) };
}

const frameOf = (page: WebContents, id: number): WebFrameMain | undefined =>
  page.mainFrame.framesInSubtree.find((each) => each.frameTreeNodeId === id);

/** What the frame `id` shows: its path, title and chosen month. */
async function frameState(page: WebContents, id: number) {
  const frame = frameOf(page, id);
  if (frame === undefined) return { path: "", title: "gone", value: "" };
  const title: unknown = await frame.executeJavaScript("document.title");
  const value: unknown = await frame.executeJavaScript(
    'document.getElementById("start")?.value ?? ""',
  );
  return { path: new URL(frame.url).pathname, title, value };
}

/**
 * Ends once the frame `id` shows the next page it loads. No script is asked of the frame before that
 * page is in it: a page that goes while it is asked never answers, which held this run at times.
 */
async function nextPageIn(page: WebContents, id: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  const came = (...navigated: [unknown, string, number, string, boolean, number, number]) => {
    if (frameIdOf(page, navigated[5], navigated[6]) === id) resolve();
  };
  page.on("did-frame-navigate", came);
  await waitsFor("the frame's next page", promise);
  page.off("did-frame-navigate", came);
  await waitsFor(
    "the frame's next page to load",
    frameOf(page, id)?.executeJavaScript(LOADED) ?? Promise.resolve(),
  );
}

/** The page's three frames, in the order the page lists them. */
function framesIn(page: WebContents): [WebFrameMain, WebFrameMain, WebFrameMain] {
  const [first, second, third] = page.mainFrame.frames;
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error("The page shows no three frames");
  }
  return [first, second, third];
}

/** Sends the form in `frame` by the page's own script, and gives the form the watch holds. */
async function sendIn(heard: Heard, frame: WebFrameMain): Promise<HeldForm> {
  const held = nextHeld(heard);
  await waitsFor("a page to run the script that sends its form", frame.executeJavaScript(SENDS));
  return held;
}

/**
 * Two frames each send their form, the second after the first is held: the tab holds one form,
 * the newest, so Send it on the first sends nothing, and the first frame keeps its form.
 */
async function twoFrames(tab: Tab) {
  await openPage(tab, "/frame-forms");
  const [first, second] = framesIn(tab.page);
  await first.executeJavaScript('document.getElementById("start").value = "March"');
  const older = await sendIn(tab.heard, first);
  const newer = await sendIn(tab.heard, second);
  const firstSent = sendForm(older.id);
  const answered = nextPageIn(tab.page, second.frameTreeNodeId);
  const secondSent = sendForm(newer.id);
  await answered;
  return {
    named: tab.heard.replaced.get(newer.id) === older.id,
    firstSent,
    secondSent,
    first: await frameState(tab.page, first.frameTreeNodeId),
    second: await frameState(tab.page, second.frameTreeNodeId),
  };
}

/** A frame sends its form, which Send it lets go, then another frame sends its own. */
async function sentThenNewer(tab: Tab) {
  await openPage(tab, "/frame-forms");
  const [first, second] = framesIn(tab.page);
  const older = await sendIn(tab.heard, first);
  sendForm(older.id);
  const newer = await sendIn(tab.heard, second);
  const olderEnd = await endOf(tab.heard, older.id);
  dropForms();
  return { named: tab.heard.replaced.get(newer.id) ?? "none", olderEnd };
}

/** A frame whose page makes window.stop() do nothing sends its form, then another frame does. */
async function stopChanged(tab: Tab) {
  await openPage(tab, "/frame-forms");
  const [first, , third] = framesIn(tab.page);
  const changed = await sendIn(tab.heard, third);
  const failed = once(tab.page, "did-fail-load");
  const newer = await sendIn(tab.heard, first);
  const [, code]: unknown[] = await waitsFor("the changed frame's load to fail", failed);
  const changedSent = sendForm(changed.id);
  dropForms();
  return { changedSent, failed: code, newerEnded: await endOf(tab.heard, newer.id) };
}

/** The page sends its own form, then a frame of it sends its form. */
async function ancestor(tab: Tab) {
  await openPage(tab, "/frame-forms");
  const [first] = framesIn(tab.page);
  await sendIn(tab.heard, tab.page.mainFrame);
  const child = await sendIn(tab.heard, first);
  return { childEnd: await endOf(tab.heard, child.id) };
}

/**
 * The page sends its own form, then sends it again while the first is held. Chromium ends the
 * first before the guard sees the second, which takes the first's line all the same.
 */
async function sentTwice(tab: Tab) {
  await openPage(tab, "/frame-forms");
  const older = await sendIn(tab.heard, tab.page.mainFrame);
  const newer = await sendIn(tab.heard, tab.page.mainFrame);
  dropForms();
  await endOf(tab.heard, newer.id);
  return { named: tab.heard.replaced.get(newer.id) === older.id };
}

/**
 * A page sends its form, Send it lets it go, and its site answers with bytes that are not HTTP: how
 * the form ended, and the error the tab's load failed with.
 */
async function unanswered(tab: Tab) {
  await openPage(tab, "/choice-posts-unanswered");
  const form = await sendIn(tab.heard, tab.page.mainFrame);
  const failed = once(tab.page, "did-fail-load");
  sendForm(form.id);
  const [, code]: unknown[] = await waitsFor("the page's load to fail", failed);
  return { end: await endOf(tab.heard, form.id), failed: code };
}

/**
 * A form Send it lets go to the address the unanswered page's list names `action`: how it ended.
 */
async function movedOn(tab: Tab, action: string) {
  await openPage(tab, `/choice-posts-unanswered?${new URLSearchParams({ to: action })}`);
  const form = await sendIn(tab.heard, tab.page.mainFrame);
  sendForm(form.id);
  return { end: await endOf(tab.heard, form.id) };
}

/** Its site moves the form on with a 307, and the new address gives no answer. */
const movedUnanswered = (tab: Tab) => movedOn(tab, "moves");

/** Its site moves the form on with a 307, and the new address takes it. */
const movedReceived = (tab: Tab) => movedOn(tab, "moves-on");

/** A form Send it lets go to an address that refuses its connection: how it ended. */
const refused = (tab: Tab) => movedOn(tab, "nowhere");

/** Its site has the form and moves it on with a 307 within the site, which then refuses it. */
const movedThenGone = (tab: Tab) => movedOn(tab, "moves-then-gone");

/** The person presses a key in `page`, once the tab has noted it. */
async function pressIn(page: WebContents) {
  const noted = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: "a" });
  await waitsFor("the tab to note the key", noted);
  page.sendInputEvent({ type: "keyUp", keyCode: "a" });
}

/**
 * A form Send it lets go to `action`, whose site has it and moves it on with a 307 to another
 * site: how it ended, and the site and end of the form held again there, if one is. With
 * `pressed`, the person presses in the tab just before Send it.
 */
async function movedOff(tab: Tab, action: string, pressed = false) {
  await openPage(tab, `/choice-posts-unanswered?${new URLSearchParams({ to: action })}`);
  const form = await sendIn(tab.heard, tab.page.mainFrame);
  if (pressed) await pressIn(tab.page);
  sendForm(form.id);
  const end = await endOf(tab.heard, form.id);
  // A form held again is held as the first one's line ends, before that end is heard here.
  const again = tab.heard.held.at(-1);
  if (again === undefined || again.id === form.id) return { end, site: "", againEnd: "" };
  sendForm(again.id);
  return { end, site: again.site, againEnd: await endOf(tab.heard, again.id) };
}

/** Its site moves the form on with a 307 to localhost, another site, which takes it. */
const movedOffReceived = (tab: Tab) => movedOff(tab, "moves-off");

/** Its site has the form and moves it on with a 307 to another site, where nothing listens. */
const movedNowhere = (tab: Tab) => movedOff(tab, "moves-nowhere");

/** As `movedNowhere`, with a press of the person's in the tab just before Send it. */
const pressedMovedNowhere = (tab: Tab) => movedOff(tab, "moves-nowhere", true);

/** Its site moves the form on within itself, then on to another site, where nothing listens. */
const movedWithinThenOff = (tab: Tab) => movedOff(tab, "moves-within");

/** A form Send it let go to a site that never answers, whose new tab then closes: how it ended. */
async function closedOnItsWay(tab: Tab) {
  const held = nextHeld(tab.heard);
  const opened = await sendToNewWindow(tab, "blank", "silent");
  const form = await held;
  sendForm(form.id);
  opened.close();
  return { end: await endOf(tab.heard, form.id) };
}

function heardForms(): { heard: Heard; watch: Parameters<typeof openTab>[1]["forms"] } {
  const heard: Heard = { held: [], replaced: new Map(), ended: [], events: new EventEmitter() };
  const watch = {
    takes: () => {
      if (heard.linesLeft !== undefined) heard.linesLeft -= 1;
      const pressed = heard.pressAfterRefusal;
      heard.pressAfterRefusal = undefined;
      pressed?.sendInputEvent({ type: "keyDown", keyCode: "a" });
      pressed?.sendInputEvent({ type: "keyUp", keyCode: "a" });
      return heard.linesLeft === undefined || heard.linesLeft >= 0;
    },
    held: (form: HeldForm, replaced: string | undefined) => {
      heard.held.push(form);
      heard.replaced.set(form.id, replaced);
      heard.events.emit("held", form);
    },
    ended: (form: HeldForm, end: FormEnd) => {
      heard.ended.push({ id: form.id, end });
      heard.events.emit("ended");
    },
  };
  return { heard, watch };
}

export async function holdTab({ page, result }: { page: string; result: string }): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { heard, watch } = heardForms();
  const opened = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: watch,
  });
  opened.place({ x: 0, y: 0, ...SIZE });
  const tab = { page: opened.page, reader: pageReaderFor(opened.page), server: page, heard };
  const runs = {
    sameWindow,
    dropped,
    newWindow,
    newWindowDropped,
    pressedAfterOpen,
    namedDropped,
    twoFrames,
    sentThenNewer,
    stopChanged,
    ancestor,
    sentTwice,
    cancelledAtOpening,
    unanswered,
    movedUnanswered,
    movedReceived,
    refused,
    movedNowhere,
    movedOffReceived,
    movedWithinThenOff,
    pressedMovedNowhere,
    movedThenGone,
    closedOnItsWay,
    movedBackToHttp,
    // The last one, as its windows stay open.
    atLimit,
  };
  const seen: Record<string, unknown> = {};
  for (const [name, run] of Object.entries(runs)) {
    seen[name] = await endsInTime<unknown>(name, () => run(tab));
    // Each run's result is kept at once, so a run that hangs leaves the ones before it to read.
    writeFileSync(result, `${JSON.stringify(seen)}\n`);
  }
  await tab.reader.close();
}
