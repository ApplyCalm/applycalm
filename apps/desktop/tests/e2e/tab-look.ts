// What tab-host.ts runs for tab-look.e2e.ts: a tab whose pages the person told to look light, in a
// dark app, in a window that never shows. It asks each page itself which scheme it was told, with
// no agent, while the agent reads and after, and as the look changes.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import {
  lookOf,
  pictureOf,
  relayLeaves,
  relayTakes,
  setLook,
} from "@applycalm/browser-engine/look";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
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
  NO_LINE,
  openChild,
  prefersDark,
  type Run,
  schemesIn,
  SIZE,
} from "./tab-scheme.ts";

type Told = WebContents | WebFrameMain;

// Each ends once the page is told that scheme, at once when it is told it already.
const UNTIL_DARK = `new Promise((told) => { const dark = ${DARK}; if (dark.matches) told(true); else dark.addEventListener("change", () => told(true), { once: true }); })`;
const UNTIL_LIGHT = `new Promise((told) => { const dark = ${DARK}; if (dark.matches) dark.addEventListener("change", () => told(true), { once: true }); else told(true); })`;
const darkIn = (page: Told): Promise<unknown> => page.executeJavaScript(UNTIL_DARK);
const lightIn = (page: Told): Promise<unknown> => page.executeJavaScript(UNTIL_LIGHT);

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

const turn = () =>
  new Promise<void>((next) => {
    setImmediate(next);
  });

/** Ends once the page's debugger is held again, however many turns of the loop that takes. */
async function heldAgain(page: WebContents): Promise<void> {
  if (page.debugger.isAttached()) return;
  await turn();
  return heldAgain(page);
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
async function readLight(tab: BrowserTab, child: WebContents) {
  const before = await toldOf(tab, child);
  await Promise.all([tab.page, child].map(keepChanges));
  const reader = pageReaderFor(tab.page);
  const read = await reader.snapshot();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  await frameTold(tab, lightIn);
  const whileRead = await toldOf(tab, child);
  // The reader's pages draw frames, so a scheme that changed as the reader came was heard by now.
  const changes = await Promise.all([tab.page, child].map((one) => one.executeJavaScript("told")));
  await reader.close();
  await frameTold(tab, lightIn);
  const after = await toldOf(tab, child);
  return { before, reached, whileRead, changes, after, kept: held([tab.page, child]) };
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
  await setLook(tab.page, "system");
  await frameTold(tab, darkIn);
  const followed = await toldOf(tab, child);
  await setLook(tab.page, "light");
  await frameTold(tab, lightIn);
  return { reader, atStart, followed, lightened: await toldOf(tab, child) };
}

/** The debugger is taken from the reader from outside, as Chromium does when it ends a session. */
async function detachedOutside(tab: BrowserTab, child: WebContents) {
  tab.page.debugger.detach();
  await heldAgain(tab.page);
  await frameTold(tab, lightIn);
  return { told: await toldOf(tab, child), kept: held([tab.page, child]) };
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
  const byRelay = held([second]);
  await closed(second);
  const read = await reader.snapshot();
  await reader.close();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  return { byRelay, reached, held: held([tab.page]) };
}

/** How many of a picture's pixels lie across and down one of the tab's, and its corner's colour. */
function sizeOf(data: string) {
  const picture = nativeImage.createFromBuffer(Buffer.from(data, "base64"));
  const { width, height } = picture.getSize();
  const scale = [width / SIZE.width, height / SIZE.height];
  const near = { x: 2 * (scale[0] ?? 0), y: 2 * (scale[1] ?? 0), width: 1, height: 1 };
  return { scale, corner: [...picture.crop(near).toBitmap().subarray(0, 4)] };
}

/** A picture of the page with each holder of its debugger, with none, and as the holder changes. */
async function pictured(tab: BrowserTab) {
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
  const both = await Promise.all([pictureOf(tab.page), pictureOf(tab.page)]);
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  const pictures = [byLook, byRelay, alone, taken, freedMidway, ...both.map(sizeOf)];
  return { pictures, kept, reached, freed, left: held([tab.page]) };
}

export async function lookOfTab({ page, result }: Run): Promise<void> {
  // The app gives Electron its own appearance as the theme (main.ts).
  nativeTheme.themeSource = "dark";
  const window = new BrowserWindow(HIDDEN);
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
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
  const read = await readLight(tab, child);
  const moves = await moveAndBack(tab, page);
  const { reader, ...changed } = await changeWhileRead(tab, child);
  const outside = await detachedOutside(tab, child);
  await reader.close();
  await setLook(tab.page, "system");
  await frameTold(tab, darkIn);
  const released = { told: await toldOf(tab, child), held: held([tab.page, child]) };
  // Each scheme that reached the page, a session of a frame of its own, and the opened tab.
  const sent = [schemesIn(toFirst, false), schemesIn(toFirst, true), schemesIn(toChild, false)];
  const closing = await closedWhileHeld(window, tab, child);
  const pictures = await pictured(tab);
  const seen = {
    system,
    inherited,
    ...read,
    ...moves,
    ...changed,
    outside,
    released,
    sent,
    closing,
    pictures,
  };
  writeFileSync(result, `${JSON.stringify(seen)}\n`);
}
