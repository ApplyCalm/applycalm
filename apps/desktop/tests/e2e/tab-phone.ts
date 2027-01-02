// What the runs of a tab pressed as the phone companion plans to press it share (ARCHITECTURE §8):
// the app's window as a person leaves it, and the phone's tap, text and key. Every window shows
// inactive, on top in a corner of the screen, and takes no press of the mouse (AGENTS.md, rule 1).
import { once } from "node:events";
import { mayPost, personHandsBack } from "@applycalm/browser-engine/presses";
import {
  markPicture,
  type Picture,
  type RemoteAnswer,
  type RemoteInput,
  remotePress,
} from "@applycalm/browser-engine/remote-press";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { Option, Schema } from "effect";
import {
  app,
  BrowserWindow,
  type Rectangle,
  screen,
  type WebContents,
  type WebFrameMain,
} from "electron";
import { inPage } from "./tab-press.ts";

export const SIZE = { width: 520, height: 420 };
// macOS calls a window covered only when what lies over it reaches past the window's shadow too.
const PAST_SHADOW = 60;

/**
 * How the app's window is while the person holds the phone. In all but the first the tab was drawn
 * before. "put-away" is a window in view whose tab is behind another screen of the app, and "closed"
 * one the person closed while the app goes on without it.
 */
const Place = Schema.Literals([
  "never-shown",
  "in-view",
  "put-away",
  "minimized",
  "covered",
  "closed",
]);
export type Place = typeof Place.Type;
const readPlace = Schema.decodeUnknownSync(Place);

/** The place a test names after the "#" of `address`. */
export const placeIn = (address: string): Place => readPlace(new URL(address).hash.slice(1));

/**
 * Whose reader the tab has: nobody's, or the agent's, connected as for a fill turn. With "later" the
 * run lets the engine take the tab's debugger itself.
 */
export type Reader = "nobody" | "agent" | "later";

export interface Opening {
  readonly address: string;
  readonly place: Place;
  readonly reader: Reader;
}

export interface PhoneTab {
  readonly page: WebContents;
  readonly controls: BrowserTab;
  readonly reader: PageReader;
  /** The debugger's session of the frame from another site, once the page has one. */
  readonly frameSession: () => string;
  /** What waits for the next form the tab holds. */
  readonly waiting: (() => void)[];
  readonly close: () => Promise<void>;
}

function inCorner(grow: number): Rectangle {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + workArea.width - SIZE.width - 2 * PAST_SHADOW - grow,
    y: workArea.y + workArea.height - SIZE.height - 2 * PAST_SHADOW - grow,
    width: SIZE.width + 2 * grow,
    height: SIZE.height + 2 * grow,
  };
}

function quietWindow(grow: number, frame: boolean): BrowserWindow {
  const window = new BrowserWindow({ show: false, frame, alwaysOnTop: true, ...inCorner(grow) });
  window.setIgnoreMouseEvents(true);
  return window;
}

/** Starts a view transition that never ends, from whose start a page draws nothing. */
export const UNDRAWN =
  "new Promise((begun) => document.startViewTransition(() => new Promise(() => begun(true))))";

/** Ends once the page has drawn, which one that is hidden and not told of the focus never does. */
export const DRAWN =
  "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))";

// A page hears a second late that its window is covered.
const HIDDEN =
  'new Promise((done) => { const look = () => document.visibilityState === "hidden" && done(true); addEventListener("visibilitychange", look); look(); })';

/** Puts the drawn `window` in its place, and gives the window that covers it, if one does. */
async function putIn(place: Place, window: BrowserWindow, controls: BrowserTab) {
  if (place === "put-away") controls.place(undefined);
  if (place === "minimized") {
    const minimized = once(window, "minimize");
    window.minimize();
    await minimized;
  }
  if (place === "closed") window.hide();
  if (place !== "covered") return undefined;
  const cover = quietWindow(PAST_SHADOW, false);
  const hidden = once(window, "hide");
  cover.showInactive();
  await hidden;
  return cover;
}

const Attached = Schema.Struct({
  sessionId: Schema.String,
  targetInfo: Schema.Struct({ type: Schema.Literal("iframe") }),
});
const readAttached = Schema.decodeUnknownOption(Attached);

/** Hears the session of the page's frame from another site, whoever asks the debugger for it. */
export function frameSessionOf(page: WebContents): () => string {
  let session = "";
  page.debugger.on("message", (_event, method, params) => {
    if (method !== "Target.attachedToTarget") return;
    session = Option.match(readAttached(params), {
      onNone: () => session,
      onSome: ({ sessionId }) => sessionId,
    });
  });
  return () => session;
}

const AUTO_ATTACH = { autoAttach: true, waitForDebuggerOnStart: false, flatten: true };

/** Opens `address` in a tab of a window that is in its `place` once this ends. */
async function openPhoneTab({ address, place, reader: readBy }: Opening): Promise<PhoneTab> {
  const window = quietWindow(0, place === "minimized");
  const waiting: (() => void)[] = [];
  const controls = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: {
      takes: () => true,
      held: () => {
        for (const each of waiting.splice(0)) each();
      },
      ended: () => undefined,
    },
  });
  const { page } = controls;
  controls.place({ x: 0, y: 0, ...SIZE });
  if (place !== "never-shown") window.showInactive();
  await page.loadURL(address);
  if (place !== "never-shown") await inPage(page, DRAWN);
  const cover = await putIn(place, window, controls);
  if (place !== "in-view") await inPage(page, HIDDEN);
  const reader = pageReaderFor(page);
  const frameSession = frameSessionOf(page);
  if (readBy === "agent") await reader.snapshot();
  if (readBy === "nobody") {
    page.debugger.attach("1.3");
    await page.debugger.sendCommand("Target.setAutoAttach", AUTO_ATTACH);
  }
  const close = async () => {
    await reader.close();
    cover?.destroy();
    window.destroy();
  };
  return { page, controls, reader, frameSession, waiting, close };
}

/**
 * Tells the page it has the focus, as T3 Code's preview and the agent's reader do, and ends once it
 * drew. A page loses a tap that comes before its first drawing.
 */
export async function tellFocus(page: WebContents): Promise<void> {
  await page.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
  await inPage(page, DRAWN);
}

const readPoint = Schema.decodeUnknownSync(Schema.Struct({ x: Schema.Number, y: Schema.Number }));
export type Point = ReturnType<typeof readPoint>;

/** Scrolls what `script` gives into the middle of the page or the frame it runs in, and around it. */
export const scrollsTo = (within: Pick<WebContents, "executeJavaScript">, script: string) =>
  within.executeJavaScript(`${script}.scrollIntoView({ block: "center" }); null`);

/** Where the middle of what `script` gives is, in the page or the frame it runs in. */
export async function middleOf(within: Pick<WebContents, "executeJavaScript">, script: string) {
  return readPoint(
    await within.executeJavaScript(
      `(() => { const one = ${script}; const box = one.getBoundingClientRect(); return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }; })()`,
    ),
  );
}

const PAGE_SIZE = "({ x: innerWidth, y: innerHeight })";

/**
 * Where the place `at` of `page` is on `picture`, as a phone works it out: its share of what the
 * picture shows, in the size the picture says it has.
 */
export async function placeOn(
  { mainFrame }: WebContents,
  { width, height }: { readonly width: number; readonly height: number },
  at: Point,
): Promise<Point> {
  const page = readPoint(await mainFrame.executeJavaScript(PAGE_SIZE));
  return { x: Math.round((at.x / page.x) * width), y: Math.round((at.y / page.y) * height) };
}

/** The phone's tap: a press and a release through the tab's debugger, which marks no act. */
export async function taps(page: WebContents, at: Point, session?: string): Promise<void> {
  for (const type of ["mousePressed", "mouseReleased"]) {
    const event = { type, ...at, button: "left", clickCount: 1 };
    await page.debugger.sendCommand("Input.dispatchMouseEvent", event, session);
  }
}

/** The phone's text, all of it at once. */
export const types = (page: WebContents, text: string, session?: string) =>
  page.debugger.sendCommand("Input.insertText", { text }, session);

/** The phone's key as the plan sends it, through Electron. It ends once Electron told of it. */
export async function keys(page: WebContents, key: string): Promise<void> {
  const heard = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: key });
  await heard;
  // A field sends its form on the character of Enter, which comes after the key.
  if (key === "Enter") page.sendInputEvent({ type: "char", keyCode: key });
  page.sendInputEvent({ type: "keyUp", keyCode: key });
}

export interface Key {
  readonly key: string;
  readonly code: string;
  readonly windowsVirtualKeyCode: number;
  readonly text?: string;
}
export const BACKSPACE: Key = { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 };
export const ENTER: Key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" };

/** A key through the debugger, the one way into a frame from another site. */
export async function debuggerKeys(page: WebContents, key: Key, session?: string): Promise<void> {
  const { text, ...up } = key;
  await page.debugger.sendCommand(
    "Input.dispatchKeyEvent",
    { type: "keyDown", text, ...up },
    session,
  );
  await page.debugger.sendCommand("Input.dispatchKeyEvent", { type: "keyUp", ...up }, session);
}

/** Sends `input`, made on `picture`, through the engine's one way in, from a phone that holds the tab. */
export const phonesOn = (page: WebContents, picture: Picture, input: RemoteInput) =>
  remotePress(page, picture, input, () => true);

/** Sends `input` as `phonesOn` does, on a picture made just now. */
export async function phones(page: WebContents, input: RemoteInput): Promise<RemoteAnswer> {
  const picture = await markPicture(page);
  return picture === undefined ? "not-ready" : phonesOn(page, picture, input);
}

/** The picture of `page` as it is now. */
export async function pictured(page: WebContents): Promise<Picture> {
  const picture = await markPicture(page);
  if (picture === undefined) throw new Error("The page gave no picture");
  return picture;
}

/** The title of a page, where a tap does nothing, and the first field of the form copies. */
export const HEADING = 'document.querySelector("h1")';
export const FIRST = 'document.querySelector("#first_name")';
/** Counts the person's own input that the page or the frame hears from now on. */
export const LISTENS =
  'window.heard = 0; for (const type of ["mousedown", "keydown", "input", "wheel"]) addEventListener(type, ({ isTrusted }) => (heard += isTrusted ? 1 : 0), true); null';

/** Runs `send`, and says whether the browser engine counts it as the person's press. */
export async function counts(page: WebContents, send: () => Promise<unknown>): Promise<boolean> {
  personHandsBack(page);
  await send();
  return mayPost(page, Date.now());
}

const readFrom = Schema.decodeUnknownSync(
  Schema.Struct({ left: Schema.Number, top: Schema.Number }),
);
const FRAME_AT =
  '(() => { const one = document.querySelector("iframe"); const { x, y } = one.getBoundingClientRect(); return { left: Math.round(x + one.clientLeft), top: Math.round(y + one.clientTop) }; })()';

/** Where in `within`, a page or a frame, the place `at` of its first frame is. */
export async function placeInPage(within: Pick<WebContents, "executeJavaScript">, at: Point) {
  const { left, top } = readFrom(await within.executeJavaScript(FRAME_AT));
  return { x: at.x + left, y: at.y + top };
}

/** The first frame within the page that `is` picks. */
export function frameAs(page: WebContents, is: (frame: WebFrameMain) => boolean): WebFrameMain {
  const frame = page.mainFrame.framesInSubtree.find((one) => one !== page.mainFrame && is(one));
  if (frame === undefined) throw new Error("The page holds no such frame");
  return frame;
}

/** The page's frame from another site. The form server serves both sites. */
export const otherSitesFrame = (page: WebContents): WebFrameMain =>
  frameAs(page, ({ url }) => URL.canParse(url) && new URL(url).hostname === "localhost");

// Electron quits once its last window closes, and a run opens one window after another.
app.on("window-all-closed", () => undefined);

/** Opens a phone's tab for `body`, and closes it after. */
export async function inPhoneTab<A>(
  open: Opening,
  body: (tab: PhoneTab) => Promise<A>,
): Promise<A> {
  const tab = await openPhoneTab(open);
  try {
    return await body(tab);
  } finally {
    await tab.close();
  }
}
