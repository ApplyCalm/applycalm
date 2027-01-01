// What tab-host.ts runs for phone-stream-ends.e2e.ts: the engine's stream of a tab's pictures as the
// page moves on, crashes, closes or opens a box, beside a look and the More menu's picture, with two
// viewers, at its largest, and as the app quits.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { pictureOf, setLook } from "@applycalm/browser-engine/look";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { Option, Schema } from "effect";
import { app, BrowserWindow, nativeImage, nativeTheme, type WebContents } from "electron";
import { catchBoxes, type DrawnBoxes } from "./page-boxes.ts";
import {
  PAINTED,
  moves,
  numberIn,
  numbers,
  rests,
  shows,
  takes,
  until,
  watches,
  SECOND,
} from "./tab-phone-viewer.ts";
import { DRAWN } from "./tab-phone.ts";
import { inPage, type Run } from "./tab-press.ts";
import { FRAME_FIELD, NO_LINE, openChild, prefersDark } from "./tab-scheme.ts";

const SIZE = { width: 1000, height: 800 };
const isHeld = (page: WebContents) => page.debugger.isAttached();

/** Runs `body` on `address` in a tab of the person's, in a window of its own that never shows. */
async function inTab<A>(
  address: string,
  body: (page: WebContents, window: BrowserWindow) => Promise<A>,
  size = SIZE,
): Promise<A> {
  const window = new BrowserWindow({ show: false, ...size });
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => true,
    agentHas: () => false,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  tab.place({ x: 0, y: 0, ...size });
  await tab.page.loadURL(address);
  try {
    return await body(tab.page, window);
  } finally {
    window.destroy();
  }
}

/** The page moves to others of its own site and of another, while it draws all the time. */
async function movesOn(page: WebContents) {
  const address = page.getURL();
  const other = address.replace("127.0.0.1", "localhost");
  const watcher = watches(page, true);
  const [last, trips] = [2000, [address, other, address, other]];
  for (const [index, next] of trips.entries()) {
    await numbers(page);
    // Each document counts within a hundred of its own, so a picture says which one it shows.
    await inPage(page, `shows(${(index + 1) * 300}); null`);
    await moves(page);
    await takes(watcher, 5);
    await page.loadURL(next);
  }
  await numbers(page);
  await shows(page, last);
  await until(watcher, last);
  watcher.viewer.leave();
  // One made of the page that left must not carry the mark of the page that came.
  const old = watcher.pictures.filter((one) => numberIn(one) < one.mark).length;
  return { old, held: isHeld(page) };
}

/**
 * A box that moves by itself, and a script that holds the page for `ms` now and then. Chromium then
 * starts on a page's next drawing while the one before is still on its way.
 */
const stalls = (ms: number) => `{
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;top:200px;width:50px;height:50px;background:red";
  document.documentElement.append(box);
  box.animate({ transform: ["none", "translateX(300px)"] }, { duration: 700, iterations: Infinity });
  let pause = 0;
  const holds = () => {
    const began = performance.now();
    while (performance.now() - began < ${ms});
    pause = (pause * 7 + 13) % 97;
    setTimeout(holds, 17 + pause);
  };
  holds();
} null`;

/** How many of 150 pictures of a page that stalls now and then are older than their mark. */
async function stalling(page: WebContents) {
  await numbers(page);
  await inPage(page, stalls(12));
  await moves(page);
  const watcher = watches(page, true);
  const old = await takes(watcher, 150);
  watcher.viewer.leave();
  return { old, held: isHeld(page) };
}

/** The same of a frame from another site, which draws in a process of its own. */
async function stallingFrame(page: WebContents) {
  const [frame] = page.mainFrame.frames;
  if (frame === undefined) throw new Error("The page has no frame");
  await inPage(
    page,
    'document.querySelector("iframe").style = "position:fixed;top:0;left:0"; null',
  );
  await numbers(frame);
  await inPage(frame, stalls(40));
  await moves(frame);
  const watcher = watches(page, true, frame);
  const old = await takes(watcher, 150);
  watcher.viewer.leave();
  return { old, apart: frame.processId !== page.mainFrame.processId };
}

/**
 * Whether ten pictures of a page come in less time than the stream would wait for its frame each time,
 * with the frame out of sight or hidden, and whether they come while it hangs.
 */
async function besideFrame(page: WebContents) {
  const [frame] = page.mainFrame.frames;
  if (frame === undefined) throw new Error("The page has no frame");
  await numbers(page);
  await moves(page);
  const watcher = watches(page, true);
  await inPage(frame, PAINTED);
  const quick: boolean[] = [];
  for (const look of ["position:absolute;top:5000px", "display:none"]) {
    await inPage(page, `document.querySelector("iframe").style = "${look}"; null`);
    await takes(watcher, 1);
    const began = performance.now();
    await takes(watcher, 10);
    quick.push(performance.now() - began < 5000);
  }
  // The frame draws again, so the stream waits for it.
  await inPage(page, 'document.querySelector("iframe").style = ""; null');
  await inPage(frame, DRAWN);
  let hangs = true;
  const hung = inPage(
    frame,
    "{ const began = performance.now(); while (performance.now() - began < 5000); } null",
  );
  void hung.then(() => (hangs = false));
  await takes(watcher, 2);
  const whileHung = hangs;
  watcher.viewer.leave();
  await hung;
  return { quick, whileHung };
}

/**
 * Opens `address` in place of a page that still loads. The promise of this load can end with the
 * error of the one it replaces, so the tab itself tells what became of it.
 */
const replaces = (page: WebContents, address: string) =>
  new Promise<void>((resolve, reject) => {
    page.once("did-navigate", (_event, at) => {
      if (at === address) resolve();
      else reject(new Error(`The tab went to ${at}`));
    });
    page.on("did-fail-load", (_event, _code, words, at) => {
      if (at === address) reject(new Error(`The tab did not open ${at}: ${words}`));
    });
    void page.loadURL(address).catch(() => undefined);
  });

/**
 * A viewer that comes just as a page opens which the tab then leaves at once. Telling a page of the
 * focus right as it was parsed crashed it when the tab moved on in that moment.
 */
async function comesEarly(page: WebContents) {
  let crashed = 0;
  page.on("render-process-gone", () => (crashed += 1));
  const address = page.getURL();
  const came: number[] = [];
  for (let round = 1; round <= 6; round += 1) {
    const parsed = once(page, "dom-ready");
    void page.loadURL(`${address}?round=${round}`);
    await parsed;
    const watcher = watches(page, true);
    await replaces(page, `${address}?then=${round}`);
    await numbers(page);
    await shows(page, round);
    await until(watcher, round);
    watcher.viewer.leave();
    came.push(round);
  }
  return { crashed, came };
}

/** The renderer crashes twice under a viewer: with a picture on its way, and with the page at rest. */
async function crashes(page: WebContents) {
  const address = page.getURL();
  const watcher = watches(page, true);
  const came: number[] = [];
  for (const number of [21, 22]) {
    await numbers(page);
    if (number === 21) await moves(page);
    else await shows(page, 5);
    await (number === 21 ? takes(watcher, 3) : until(watcher, 5));
    const gone = once(page, "render-process-gone");
    page.forcefullyCrashRenderer();
    await gone;
    await page.loadURL(address);
    await numbers(page);
    await shows(page, number);
    await until(watcher, number);
    came.push(number);
  }
  watcher.viewer.leave();
  return { came, held: isHeld(page) };
}

/** Tabs that close under their viewers: at once, with a picture on its way, and at rest. */
async function closes(first: WebContents) {
  const seen: unknown[] = [];
  for (const when of ["at once", "moving", "at rest"] as const) {
    const page = await openChild(first);
    await numbers(page);
    if (when === "moving") await moves(page);
    const watcher = watches(page, true);
    if (when !== "at once") await takes(watcher, when === "moving" ? 3 : 1);
    const gone = once(page, "destroyed");
    page.close();
    await gone;
    const all = watcher.pictures.length;
    const { viewer } = watcher;
    viewer.renew();
    viewer.seen(all);
    viewer.leave();
    await inPage(first, SECOND);
    seen.push([when, watcher.ends(), watcher.pictures.length - all]);
  }
  return seen;
}

/** Two viewers of one page, each at its own pace, which must not wake each other for ever. */
async function twoViewers(page: WebContents) {
  await numbers(page);
  const [quick, slow] = [watches(page, true), watches(page, false)];
  await slow.next();
  await moves(page);
  await takes(quick, 10);
  const slowGot = slow.pictures.length;
  const last = await rests(page);
  await until(quick, last);
  slow.viewer.seen(1);
  await until(slow, last);
  slow.viewer.seen(2);
  await inPage(page, SECOND);
  const all = [quick, slow].map(({ pictures }) => pictures.length);
  await inPage(page, SECOND);
  const more = [quick, slow].map(({ pictures }, index) => pictures.length - (all[index] ?? 0));
  quick.viewer.leave();
  const oneLeft = isHeld(page);
  await shows(page, last + 1);
  const goesOn = (await until(slow, last + 1)) > 0;
  slow.viewer.leave();
  slow.viewer.leave();
  const free = isHeld(page);
  // One that comes back counts from 1 again.
  const again = watches(page, false);
  const { number } = await again.next();
  again.viewer.leave();
  return { slowGot, more, oneLeft, goesOn, free, number, held: isHeld(page) };
}

/** A light look, and the picture under the More menu, beside a stream. */
async function besideLook(page: WebContents) {
  await numbers(page);
  const watcher = watches(page, true);
  await setLook(page, "light");
  await moves(page);
  await takes(watcher, 3);
  const [picture] = await Promise.all([pictureOf(page), takes(watcher, 3)]);
  await rests(page);
  watcher.viewer.leave();
  // The look needs the debugger still, and the page is out of sight again, as before the stream.
  const after = [
    isHeld(page),
    await prefersDark(page),
    await inPage(page, "document.visibilityState"),
  ];
  const second = watches(page, true);
  await second.next();
  await setLook(page, "system");
  const kept = [isHeld(page), await prefersDark(page)];
  second.viewer.leave();
  return { picture: picture !== undefined, after, kept, held: isHeld(page) };
}

/** A box holds the page, and with it the pictures. Its answer brings them back. */
async function besideBox(page: WebContents, boxes: DrawnBoxes) {
  await numbers(page);
  const asks = "setTimeout(() => { confirm('Go on?'); shows(77); }); null";
  const watcher = watches(page, true);
  await watcher.next();
  await inPage(page, asks);
  const box = await boxes.next();
  watcher.viewer.renew();
  box.answer(true);
  await until(watcher, 77);
  // The last viewer leaves under a box while the page waits to move on. Letting the debugger go then
  // would end the whole app.
  await inPage(page, asks);
  const last = await boxes.next();
  const freed = once(page.debugger, "detach");
  const moved = page.loadURL(page.getURL());
  watcher.viewer.leave();
  const underBox = isHeld(page);
  last.answer(true);
  await Promise.all([moved, freed]);
  return { underBox, held: isHeld(page) };
}

const readTarget = Schema.decodeUnknownOption(
  Schema.Struct({ targetInfo: Schema.Struct({ type: Schema.String, url: Schema.String }) }),
);

/** Hears of each frame from another site, and of those in it, with and without the agent's reader. */
async function framesHeard(page: WebContents) {
  let heard: string[] = [];
  let wakes = Promise.withResolvers<void>();
  page.debugger.on("message", (_event, method, params) => {
    if (method !== "Target.attachedToTarget") return;
    heard.push(Option.getOrThrow(readTarget(params)).targetInfo.type);
    wakes.resolve();
    wakes = Promise.withResolvers();
  });
  const two = async (): Promise<string[]> => {
    if (heard.length >= 2) return heard;
    await wakes.promise;
    return two();
  };
  const watcher = watches(page, true);
  const alone = await two();
  heard = [];
  const reader = pageReaderFor(page);
  const read = await reader.snapshot();
  // A read that was refused says why.
  const reached = "read" in read ? read.read.tree.includes(FRAME_FIELD) : read.refused;
  const byAgent = [...new Set(heard)];
  heard = [];
  await reader.close();
  const again = await two();
  watcher.viewer.leave();
  return { alone, reached, byAgent, again, held: isHeld(page) };
}

// Black and white at random in each of the page's pixels, which a JPEG shrinks the least.
const NOISE = `{
  const canvas = Object.assign(document.createElement("canvas"), { width: innerWidth, height: innerHeight });
  canvas.style.cssText = "position:fixed;inset:0;z-index:9999";
  document.documentElement.append(canvas);
  const paper = canvas.getContext("2d");
  const image = paper.createImageData(canvas.width, canvas.height);
  for (let at = 0; at < image.data.length; at += 1) image.data[at] = at % 4 === 3 || Math.random() < 0.5 ? 255 : 0;
  paper.putImageData(image, 0, 0);
} null`;

/** The largest picture a page can make: how many bytes, and how its size and the page's compare. */
async function largest(page: WebContents) {
  await numbers(page);
  await inPage(page, NOISE);
  const watcher = watches(page, false);
  const { jpeg, width, height } = await watcher.next();
  watcher.viewer.leave();
  const made = nativeImage.createFromBuffer(Buffer.from(jpeg)).getSize();
  return { bytes: jpeg.length, page: [width, height], picture: [made.width, made.height] };
}

export async function phoneEndsOfTab({ page: address, result }: Run): Promise<void> {
  nativeTheme.themeSource = "dark";
  const boxes = catchBoxes();
  const nested = new URL("/employer-nested", address).href;
  const framed = new URL("/employer", address).href;
  const seen = {
    moved: await inTab(address, movesOn),
    stalled: await inTab(address, stalling),
    stalledFrame: await inTab(framed, stallingFrame),
    besideFrame: await inTab(framed, besideFrame),
    early: await inTab(new URL("/own-form", address).href, comesEarly),
    crashed: await inTab(address, crashes),
    closed: await inTab(address, closes),
    two: await inTab(address, twoViewers),
    look: await inTab(address, besideLook),
    box: await inTab(address, (page) => besideBox(page, boxes)),
    frames: await inTab(nested, framesHeard),
    square: await inTab(address, largest, { width: 1600, height: 1600 }),
    wide: await inTab(address, largest, { width: 2400, height: 1200 }),
  };
  writeFileSync(result, JSON.stringify(seen));
}

/** The app quits with a stream at work. The run ends with the app, which exits with 0. */
export async function phoneQuitsOfTab({ page: address, result }: Run): Promise<void> {
  await inTab(address, async (page) => {
    await numbers(page);
    await moves(page);
    const watcher = watches(page, true);
    await takes(watcher, 3);
    app.once("will-quit", () =>
      writeFileSync(result, JSON.stringify(watcher.pictures.length >= 3)),
    );
    app.quit();
    await new Promise(() => undefined);
  });
}
