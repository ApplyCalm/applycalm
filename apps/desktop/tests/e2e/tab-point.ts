// What tab-host.ts runs for point.e2e.ts: a person points at the fields of a form with the mouse
// and with the keys, and then stops. It gives what each point meant, what the page heard of it, and
// what the agent's own reads show after.
import { writeFileSync } from "node:fs";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { pointAt, type PointedField } from "@applycalm/browser-engine/point";
import { fieldsOf } from "@applycalm/browser-engine/point-fields";
import { fieldAgain } from "@applycalm/browser-engine/pointed";
import { mayPost } from "@applycalm/browser-engine/presses";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, nativeImage, type WebContents } from "electron";
import { Schema } from "effect";
import { pointApartOnTab } from "./tab-point-apart.ts";
import { pointBusyOnTab } from "./tab-point-busy.ts";
import { pointEndsOnTab } from "./tab-point-ends.ts";
import { pointNamesOnTab } from "./tab-point-names.ts";

const SIZE = { width: 900, height: 700 };
const VIEW = { x: 120, y: 60, width: 600, height: 640 };
const COLOUR = { r: 200, g: 66, b: 0 };

const readSpot = Schema.decodeUnknownSync(Schema.Struct({ x: Schema.Number, y: Schema.Number }));
const readShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }));

/** Runs `code` in the page's frame of `name`, its own with none. */
function inFrame(page: WebContents, name: string, code: string): Promise<unknown> {
  const frame = page.mainFrame.framesInSubtree.find(({ url }) => url.includes(name));
  if (frame === undefined) throw new Error(`no frame ${name}`);
  return frame.executeJavaScript(code);
}

/** The middle of the element `id`, or a point in the frame, in the page's own window. */
async function middleOf(page: WebContents, id: string) {
  const code = `(() => { const b = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`;
  if (id !== "start") return readSpot(await inFrame(page, "point-at", code));
  const inner = readSpot(await inFrame(page, "point-at-inside", code));
  const board =
    "(() => { const b = document.getElementById('board').getBoundingClientRect(); return { x: b.x + 3, y: b.y + 3 }; })()";
  const outer = readSpot(await inFrame(page, "point-at", board));
  return { x: outer.x + inner.x, y: outer.y + inner.y };
}

/** The person's mouse on `page`, whose press none of the agent's is. */
function mouseOn(page: WebContents) {
  const send = (type: string, at: { x: number; y: number }, more = {}) =>
    // A mouse event the app takes gets no answer from the page.
    void page.debugger
      .sendCommand("Input.dispatchMouseEvent", { type, ...at, ...more })
      .catch(() => undefined);
  const left = { button: "left", clickCount: 1 };
  return {
    move: (at: { x: number; y: number }) => send("mouseMoved", at),
    press: (at: { x: number; y: number }) => {
      send("mousePressed", at, left);
      send("mouseReleased", at, left);
    },
  };
}

const HEARD = "({ heard: [...new Set(heard)], focus: document.activeElement.tagName })";
const heardOn = async (page: WebContents) => ({
  page: await inFrame(page, "point-at", HEARD),
  frame: await inFrame(page, "point-at-inside", HEARD),
});

/** Gives what `act` made the pointer say: the field it is then over, or the one it picked. */
function hears() {
  let next = Promise.withResolvers<PointedField | undefined>();
  const said = async (act: () => void) => {
    next = Promise.withResolvers();
    act();
    return next.promise;
  };
  return { said, tell: (field: PointedField | undefined) => next.resolve(field) };
}

// The page says nothing new between two answers of one question, so another field is in between.
const IDS = ["city", "yes", "arrow", "legend", "birth", "start", "send"];

/** How many dots of the page's picture have the outline's own colour, which the page never uses. */
async function outlined(page: WebContents): Promise<number> {
  const shot = readShot(await page.debugger.sendCommand("Page.captureScreenshot"));
  const dots = nativeImage.createFromBuffer(Buffer.from(shot.data, "base64")).toBitmap();
  let found = 0;
  // A bitmap holds each dot as blue, green, red and alpha.
  for (let at = 0; at < dots.length; at += 4)
    if (dots[at] === COLOUR.b && dots[at + 1] === COLOUR.g && dots[at + 2] === COLOUR.r) found += 1;
  return found;
}

/** Picks the button that would send the form while the agent has the tab, and then while none does. */
async function picksSend(page: WebContents, pick: () => Promise<PointedField | undefined>) {
  // A press of the person's in the page would take the tab from the agent.
  const driver = agentDrives(page, () => undefined);
  const send = await pick();
  const taken = driver.isPersons();
  driver.stop();
  await pick();
  return { send, pressed: { taken, counts: mayPost(page, Date.now()) } };
}

/** Presses the first field once the pointing ended, until the page heard it. */
async function pressesCity(page: WebContents, mouse: ReturnType<typeof mouseOn>) {
  // The page listens before the press, which may land before a later script runs.
  const listen =
    "globalThis.clicked = new Promise((go) => addEventListener('click', () => go())); 0";
  await inFrame(page, "point-at", listen);
  mouse.press(await middleOf(page, "city"));
  await inFrame(page, "point-at", "globalThis.clicked");
}

async function pointsOn(tab: BrowserTab, takes: { mouse?: Takes }) {
  const { page } = tab;
  const reader = pageReaderFor(page);
  const first = await reader.snapshot();
  const [over, picked] = [hears(), hears()];
  const pointer = pointAt(page, reader, {
    colour: COLOUR,
    onOver: over.tell,
    onPick: picked.tell,
    onUnread: () => {
      throw new Error("The page could not be read");
    },
  });
  takes.mouse = (type, at) => {
    if (type === "mouseMove") pointer.over(at);
    if (type === "mouseDown") pointer.press(at);
  };
  const mouse = mouseOn(page);
  const seen: Record<string, unknown> = {};
  for (const id of IDS) {
    const at = await middleOf(page, id);
    seen[id] = await over.said(() => mouse.move(at));
  }
  const sendAt = await middleOf(page, "send");
  const pick = () => picked.said(() => mouse.press(sendAt));
  const { send, pressed } = await picksSend(page, pick);
  const drawn = await outlined(page);
  const nothing = await over.said(() => mouse.move({ x: 580, y: 20 }));
  const keys = [
    await over.said(() => pointer.step(1)),
    await over.said(() => pointer.step(1)),
    await over.said(() => pointer.step(-1)),
    await over.said(() => pointer.step(-1)),
  ];
  const kept = await picked.said(() => pointer.pick());
  const heard = await heardOn(page);
  // The agent's refs still name what its read showed, and a pick is found again by the next read.
  const again = await reader.snapshot();
  const found = await reader.aside(async (one, read, stops) =>
    kept === undefined ? undefined : fieldAgain(await fieldsOf(one, read, stops), kept),
  );
  pointer.stop();
  delete takes.mouse;
  await pressesCity(page, mouse);
  return {
    seen,
    send,
    pressed,
    nothing,
    keys,
    kept,
    heard,
    found,
    drawn: { pointing: drawn, stopped: await outlined(page) },
    after: { ...(await heardOn(page)), counts: mayPost(page, Date.now()) },
    first,
    again,
  };
}

type Takes = (type: string, at: { x: number; y: number }) => void;

const OTHERS = {
  "#apart": pointApartOnTab,
  "#busy": pointBusyOnTab,
  "#ends": pointEndsOnTab,
  "#names": pointNamesOnTab,
};

/** What the end of its address names, as point-busy.e2e.ts asks, or the run of point.e2e.ts. */
export async function pointOnTab(run: { readonly page: string; readonly result: string }) {
  const other = Object.entries(OTHERS).find(([end]) => run.page.endsWith(end));
  if (other !== undefined) return other[1](run);
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const takes: { mouse?: Takes } = {};
  const tab = openTab(window, {
    takesMouse: (_, { type, at }) => {
      takes.mouse?.(type, at);
      return takes.mouse !== undefined;
    },
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => true,
    agentHas: () => false,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  tab.place(VIEW);
  await tab.open(new URL(run.page));
  writeFileSync(run.result, JSON.stringify(await pointsOn(tab, takes)));
  window.destroy();
}
