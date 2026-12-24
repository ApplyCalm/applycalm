// What tab-host.ts runs for tab-look.e2e.ts: a tab whose pages the person told to look light, in a
// dark app, in a window that never shows. It asks each page itself which scheme it was told, with
// no agent, while the agent reads and after, and as the look changes.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import {
  lookOf,
  pictureOf,
  relayHolds,
  relayLeaves,
  relayTakes,
  setLook,
  type Shared,
  shareDebugger,
} from "@applycalm/browser-engine/look";
import { relayTabOf } from "@applycalm/browser-engine/relay";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import {
  BrowserWindow,
  nativeImage,
  nativeTheme,
  type WebContents,
  type WebFrameMain,
} from "electron";
import {
  DARK,
  FRAME_FIELD,
  formFrame,
  HIDDEN,
  keepChanges,
  keepMedia,
  MEDIA,
  namesIn,
  NO_LINE,
  openChild,
  prefersDark,
  type Run,
  schemesIn,
  type Sent,
  SIZE,
} from "./tab-scheme.ts";

type Told = WebContents | WebFrameMain;

// Each ends once the page is told that scheme, at once when it is told it already.
const UNTIL_DARK = `new Promise((told) => { const dark = ${DARK}; if (dark.matches) told(true); else dark.addEventListener("change", () => told(true), { once: true }); })`;
const UNTIL_LIGHT = `new Promise((told) => { const dark = ${DARK}; if (dark.matches) dark.addEventListener("change", () => told(true), { once: true }); else told(true); })`;
export const darkIn = (page: Told): Promise<unknown> => page.executeJavaScript(UNTIL_DARK);
export const lightIn = (page: Told): Promise<unknown> => page.executeJavaScript(UNTIL_LIGHT);

/**
 * Ends once the page's frame from another site is told what `until` ends on. A page passes its
 * scheme on to such a frame as it works out its styles, which a shown window does for each frame
 * it draws and one that never shows does not, so the page is asked for a size first.
 */
async function frameTold(tab: BrowserTab, until: (page: Told) => Promise<unknown>): Promise<void> {
  await tab.page.executeJavaScript("document.body.offsetHeight");
  await until(formFrame(tab.page));
}

const held = (pages: readonly WebContents[]) => pages.map((one) => one.debugger.isAttached());

export const turn = () =>
  new Promise<void>((next) => {
    setImmediate(next);
  });

function throws(act: () => void): boolean {
  try {
    act();
    return false;
  } catch {
    return true;
  }
}

/** What each of the page, its frame from another site and the opened tab is told, dark as true. */
const toldOf = (tab: BrowserTab, child: WebContents) =>
  Promise.all([tab.page, formFrame(tab.page), child].map(prefersDark));

/** A tab on the System look: nothing holds its debugger, before a read and after one. */
async function systemLook(tab: BrowserTab) {
  const before = held([tab.page]);
  const reader = pageReaderFor(tab.page);
  await reader.snapshot();
  await reader.close();
  return { look: lookOf(tab.page), held: [...before, ...held([tab.page])] };
}

/** A read of the light tab, with what its pages were told before it, during it and after. */
async function readLight(tab: BrowserTab, child: WebContents, sent: readonly Sent[]) {
  const before = await toldOf(tab, child);
  await Promise.all([tab.page, child].map(keepChanges));
  const reader = pageReaderFor(tab.page);
  const read = await reader.snapshot();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  await frameTold(tab, lightIn);
  const whileRead = await toldOf(tab, child);
  // The reader's pages draw frames, so a scheme that changed as the reader came was heard by now.
  const changes = await Promise.all([tab.page, child].map((one) => one.executeJavaScript("told")));
  // The names of the features in each media command the page was sent while the reader held it.
  const asked = namesIn(sent);
  await reader.close();
  await frameTold(tab, lightIn);
  const after = await toldOf(tab, child);
  return { before, reached, whileRead, changes, asked, after, kept: held([tab.page, child]) };
}

/** The tab moves to a page of another site, then back to the page with the frame of another. */
async function moveAndBack(tab: BrowserTab, page: string) {
  await tab.page.loadURL(page.replace("127.0.0.1", "localhost"));
  const moved = await Promise.all([tab.page, formFrame(tab.page)].map(prefersDark));
  await tab.page.loadURL(page);
  await frameTold(tab, lightIn);
  const frame = formFrame(tab.page);
  const back = await Promise.all([tab.page, frame].map(prefersDark));
  const form: unknown = await frame.executeJavaScript(
    `document.body.innerText.includes(${JSON.stringify(FRAME_FIELD)})`,
  );
  return { moved, back, form };
}

/** The look changes as a read starts and while the reader is connected. */
async function changeWhileRead(tab: BrowserTab, child: WebContents) {
  const reader = pageReaderFor(tab.page);
  await Promise.all([reader.snapshot(), setLook(tab.page, "dark")]);
  await frameTold(tab, darkIn);
  const atStart = await toldOf(tab, child);
  await setLook(tab.page, "light");
  await frameTold(tab, lightIn);
  const lightened = await toldOf(tab, child);
  // System after Light, so a page that is dark again was told the app's own scheme.
  await setLook(tab.page, "system");
  await frameTold(tab, darkIn);
  const followed = await toldOf(tab, child);
  await setLook(tab.page, "light");
  await frameTold(tab, lightIn);
  return { reader, atStart, lightened, followed };
}

/** The debugger is taken from the reader from outside, as Chromium does when it ends a session. */
async function detachedOutside(tab: BrowserTab, child: WebContents, reader: PageReader) {
  tab.page.debugger.detach();
  const atOnce = held([tab.page]);
  // The look takes the debugger back one turn later, and not from inside the detach.
  await turn();
  const again = [...atOnce, ...held([tab.page])];
  await frameTold(tab, lightIn);
  const [told, kept] = [await toldOf(tab, child), held([tab.page, child])];
  // The reader's relay closed with the detach, and its close takes nothing from the look.
  await reader.close();
  return { again, told, kept, afterClose: held([tab.page, child]) };
}

/** Closes the tab, and ends two turns after it is gone, when a debugger taken back would show. */
async function closed(page: WebContents): Promise<void> {
  const gone = once(page, "destroyed");
  page.close();
  await gone;
  await turn();
  await turn();
}

/**
 * A tab closes while its look holds its debugger, and another while the reader holds it. The
 * host fails on a promise nobody handles, so a look that reached for a closed tab ends the run.
 */
async function closedWhileHeld(window: BrowserWindow, tab: BrowserTab, child: WebContents) {
  await closed(child);
  await setLook(tab.page, "light");
  const second = await openChild(window, tab.page);
  const reader = pageReaderFor(tab.page);
  await reader.snapshot();
  const byRelay = [relayHolds(second)];
  await closed(second);
  const read = await reader.snapshot();
  await reader.close();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  return { byRelay, reached, held: held([tab.page]) };
}

const OPEN_AND_CLOSE = "for (let n = 0; n < 5; n += 1) window.open(location.href).close(); true";

/** A tab closes with the telling of its look on its way, and five as soon as their page opened them. */
async function closedWhileTold(window: BrowserWindow, tab: BrowserTab) {
  const third = await openChild(window, tab.page);
  const telling = setLook(third, "dark");
  await Promise.all([closed(third), telling]);
  await tab.page.executeJavaScript(OPEN_AND_CLOSE, true);
  await turn();
  return held([tab.page]);
}

/**
 * A tab closes with a picture of its page on its way, and is asked for two more at once as
 * Chromium ends its session, before the tab is gone, as two clicks on More that land then ask.
 * First a tab the look holds, then one on System, which a picture attaches to itself. Each
 * picture comes as none.
 */
async function closedWhilePictured(window: BrowserWindow, tab: BrowserTab) {
  const pictures: Promise<readonly (string | undefined)[]>[] = [];
  for (const look of ["light", "system"] as const) {
    const child = await openChild(window, tab.page);
    await setLook(child, look);
    const coming = pictureOf(child);
    const atEnd = once(child.debugger, "detach").then(() =>
      Promise.all([pictureOf(child), pictureOf(child)]),
    );
    pictures.push(
      coming.then((one) => [one]),
      atEnd,
    );
    await closed(child);
  }
  const all = (await Promise.all(pictures)).flat();
  return all.map((one) => (one === undefined ? "none" : "picture"));
}

/**
 * A picture asked for in the turn after the light tab's debugger was taken from outside, as
 * Chromium takes a closing tab's. None comes and nothing attaches for it, and the look holds
 * the tab again a turn later.
 */
async function picturedInGap(tab: BrowserTab) {
  tab.page.debugger.detach();
  const picture = (await pictureOf(tab.page)) ?? "none";
  const atOnce = held([tab.page]);
  await turn();
  await lightIn(tab.page);
  return [picture, ...atOnce, ...held([tab.page])];
}

/** Counts the pictures the page's debugger is asked for from here on. */
function countShots(page: WebContents): () => number {
  let shots = 0;
  const send = page.debugger.sendCommand.bind(page.debugger);
  page.debugger.sendCommand = (method: string, params?: unknown, session?: string) => {
    if (method === "Page.captureScreenshot") shots += 1;
    return send(method, params, session);
  };
  return () => shots;
}

/**
 * How many of a picture's pixels lie across and down one of the tab's, and its corner's colour.
 * No picture measures as none across and none down.
 */
function sizeOf(data: string | undefined) {
  const picture = nativeImage.createFromBuffer(Buffer.from(data ?? "", "base64"));
  const { width, height } = picture.getSize();
  const scale = [width / SIZE.width, height / SIZE.height];
  const near = { x: 2 * (scale[0] ?? 0), y: 2 * (scale[1] ?? 0), width: 1, height: 1 };
  return { scale, corner: [...picture.crop(near).toBitmap().subarray(0, 4)] };
}

/** A picture of the page with each holder of its debugger, with none, and as the holder changes. */
async function pictured(tab: BrowserTab) {
  // Asked for while the tab's view is hidden, as More pressed again in the hold asks it.
  tab.place(undefined);
  const hidden = pictureOf(tab.page);
  tab.place({ x: 0, y: 0, ...SIZE });
  const whileHidden = sizeOf(await hidden);
  const byLook = sizeOf(await pictureOf(tab.page));
  const kept = held([tab.page]);
  const reader = pageReaderFor(tab.page);
  await reader.snapshot();
  const byRelay = sizeOf(await pictureOf(tab.page));
  const read = await reader.snapshot();
  await reader.close();
  await setLook(tab.page, "system");
  const alone = sizeOf(await pictureOf(tab.page));
  const freed = held([tab.page]);
  // The relay takes the debugger while a picture is on its way, as a read that starts then does.
  const coming = pictureOf(tab.page);
  relayTakes(tab.page);
  const taken = sizeOf(await coming);
  // The relay lets it go while the next is on its way, as a read that ends then does.
  const next = pictureOf(tab.page);
  relayLeaves(tab.page);
  const freedMidway = sizeOf(await next);
  const shots = countShots(tab.page);
  const both = await Promise.all([pictureOf(tab.page), pictureOf(tab.page)]);
  const twoAsked = shots();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  const all = [whileHidden, byLook, byRelay, alone, taken, freedMidway];
  const pictures = [...all, ...both.map(sizeOf)];
  return { pictures, kept, reached, freed, twoAsked, left: held([tab.page]) };
}

/**
 * A tab on System whose debugger has a sharer, as the pictures for a phone have it: an agent reads
 * it meanwhile, a look comes and goes, a picture is asked for, and the debugger is taken away.
 */
async function sharedDebugger(tab: BrowserTab) {
  const { page } = tab;
  const heard: string[] = [];
  const hears = ({ relay, fresh }: Shared) =>
    void heard.push(`${relay ? "relay" : "own"}, ${fresh ? "new" : "same"}`);
  const leave = shareDebugger(page, hears);
  const twice = throws(() => shareDebugger(page, hears));
  const reader = pageReaderFor(page);
  const read = await reader.snapshot();
  await reader.close();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  const afterReader = held([page]);
  await setLook(page, "light");
  const light = await prefersDark(page);
  await setLook(page, "system");
  await pictureOf(page);
  const afterLook = [await prefersDark(page), ...held([page])];
  page.debugger.detach();
  const inGap = [(await pictureOf(page)) ?? "none", ...held([page])];
  await turn();
  const taken = held([page]);
  // The sharer goes with a picture on its way, which lets the debugger go as it ends.
  const last = pictureOf(page);
  leave();
  leave();
  const atEnd = [...held([page]), (await last) !== undefined, ...held([page])];
  await setLook(page, "light");
  shareDebugger(page, hears)();
  const lookKeeps = held([page]);
  await setLook(page, "system");
  const afterwards = { afterLook, inGap, taken, atEnd, lookKeeps, left: held([page]) };
  return { heard, twice, reached, afterReader, light, ...afterwards };
}

/** The relay takes the debugger and lets it go, each time with a telling of the look on its way. */
async function handedOver(tab: BrowserTab, sent: readonly Sent[]) {
  const waiting = () => sent.filter((one) => !one.answered).length;
  const first = setLook(tab.page, "light");
  relayTakes(tab.page);
  await first;
  // Whether the relay holds the debugger, and how many tellings the page has yet to answer.
  const taken = [relayHolds(tab.page), waiting()];
  const twice = throws(() => relayTakes(tab.page));
  const light = await prefersDark(tab.page);
  await setLook(tab.page, "dark");
  const next = setLook(tab.page, "light");
  relayLeaves(tab.page);
  await next;
  const left = [relayHolds(tab.page), waiting()];
  const told = [light, await prefersDark(tab.page)];
  return { taken, twice, left, told, held: held([tab.page]) };
}

const FORCED = 'matchMedia("(forced-colors: active)").matches';
/** Whether the page is told dark, and whether it is told forced colours, which only Playwright asks. */
const mediaOf = async (page: WebContents) => [
  await prefersDark(page),
  await page.executeJavaScript(FORCED),
];
/** A media command of Playwright's shape, with forced colours and a scheme of its own. */
const asks = (scheme: string) => ({
  media: "",
  features: [
    { name: "prefers-color-scheme", value: scheme },
    { name: "forced-colors", value: "active" },
  ],
});

/** What Playwright asked of the page's media stays as the look changes, and its scheme never comes. */
async function mediaKept(tab: BrowserTab) {
  const reader = pageReaderFor(tab.page);
  await reader.snapshot();
  const relay = relayTabOf(tab.page);
  await relay.send(MEDIA, asks("dark"), undefined);
  const asked = await mediaOf(tab.page);
  await setLook(tab.page, "dark");
  const darkened = await mediaOf(tab.page);
  await setLook(tab.page, "light");
  // Electron sends no command to a session with an empty name, so none reaches the page that way.
  const unnamed = await Promise.resolve()
    .then(() => relay.send(MEDIA, asks("dark"), ""))
    .then(
      () => "sent",
      () => "refused",
    );
  const lightened = await mediaOf(tab.page);
  await reader.close();
  await lightIn(tab.page);
  return { asked, darkened, unnamed, lightened, after: await mediaOf(tab.page) };
}

async function crash(page: WebContents): Promise<void> {
  const gone = once(page, "render-process-gone");
  page.forcefullyCrashRenderer();
  await gone;
}

/**
 * The light tab's renderer crashes under a reader, and again with Dark chosen while it is gone. A
 * renderer that is gone answers nothing, so each telling is owed to the one that takes its place.
 */
async function crashedAndBack(tab: BrowserTab, page: string, marked: () => string) {
  const reader = pageReaderFor(tab.page);
  await reader.snapshot();
  await crash(tab.page);
  // The reader lets go, and the look takes the debugger of a page with no renderer.
  await reader.close();
  await tab.page.loadURL(page);
  await lightIn(tab.page);
  const afterReader = [await prefersDark(tab.page), ...held([tab.page])];
  // One picture is on its way as the renderer goes, and what it gives is noted with the load.
  const onItsWay: string[] = [];
  void pictureOf(tab.page).then((shot) => onItsWay.push(shot === undefined ? "none" : "picture"));
  await crash(tab.page);
  // A page with no renderer draws nothing, so there is no picture of it to wait for.
  const picture = (await pictureOf(tab.page)) ?? "none";
  // The tab's own call, as the More menu makes it, with no renderer there to be told.
  const telling = tab.look("dark");
  const said = marked();
  await tab.page.loadURL(page);
  onItsWay.push("loaded");
  await telling;
  const afterLook = [await prefersDark(tab.page), ...held([tab.page])];
  return { afterReader, onItsWay, picture, said, afterLook };
}

export async function lookOfTab({ page, result }: Run): Promise<void> {
  // The app gives Electron its own appearance as the theme (main.ts).
  nativeTheme.themeSource = "dark";
  const window = new BrowserWindow(HIDDEN);
  // The look the tab last reported, which the More menu marks.
  let marked = "";
  const tab = openTab(window, {
    onState: (state) => {
      marked = state.look;
    },
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  tab.place({ x: 0, y: 0, ...SIZE });
  await tab.page.loadURL(page);
  const system = await systemLook(tab);
  await setLook(tab.page, "light");
  await frameTold(tab, lightIn);
  const child = await openChild(window, tab.page);
  await lightIn(child);
  const inherited = lookOf(child);
  const [toFirst, toChild] = [keepMedia(tab.page), keepMedia(child)];
  const read = await readLight(tab, child, toFirst);
  const moves = await moveAndBack(tab, page);
  const { reader, ...changed } = await changeWhileRead(tab, child);
  const outside = await detachedOutside(tab, child, reader);
  await setLook(tab.page, "system");
  await frameTold(tab, darkIn);
  const released = { told: await toldOf(tab, child), held: held([tab.page, child]) };
  // Each scheme that reached the page, a session of a frame of its own, and the opened tab.
  const sent = [schemesIn(toFirst, false), schemesIn(toFirst, true), schemesIn(toChild, false)];
  const closing = await closedWhileHeld(window, tab, child);
  const whileTold = await closedWhileTold(window, tab);
  const whilePictured = await closedWhilePictured(window, tab);
  const inGap = await picturedInGap(tab);
  const pictures = await pictured(tab);
  const shared = await sharedDebugger(tab);
  const handed = await handedOver(tab, toFirst);
  const media = await mediaKept(tab);
  const crashed = await crashedAndBack(tab, page, () => marked);
  const first = { system, inherited, ...read, ...moves, ...changed, outside, released, sent };
  const closes = { closing, whileTold, whilePictured };
  const seen = { ...first, ...closes, inGap, pictures, shared, handed, media, crashed };
  writeFileSync(result, `${JSON.stringify(seen)}\n`);
}
