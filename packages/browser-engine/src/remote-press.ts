// The one way in for the input of the person's phone (ARCHITECTURE §8): a tap, a scroll, text or a
// key, each with the tab and the picture it was made on. A form may leave on a tap or a key only
// once the page heard it (presses.ts). Nothing the harness can call reaches this file. A change here
// is the owner's to read line by line (rule 28). Tested on real tabs in
// apps/desktop/tests/e2e/phone-press.e2e.ts, phone-forms.e2e.ts and phone-windows.e2e.ts.
import type { WebContents } from "electron";
import { markStarted } from "./page-started.ts";
import { agentDrivesTab, countsOnceHeard, textEndsPresses, turnsOf } from "./presses.ts";
import {
  type Command,
  documentIn,
  drawn,
  fieldIn,
  focusedFrame,
  followedOf,
  type Frame,
  frameAt,
  inFrame,
  listens,
  mainFrameOf,
  NotReady,
  type Point,
  send,
  starts,
  tappedIn,
  viewOf,
} from "./remote-frames.ts";
import { framesNow, type FrameView, scrolledUnder } from "./remote-scrolls.ts";
import { tabOwners } from "./tab-owners.ts";

/** What the tab showed when a picture of it was made. */
export interface Picture {
  readonly tab: number;
  /** The application the tab was open for. */
  readonly application: number | undefined;
  /** How often the tab had changed hands. */
  readonly turns: number;
  readonly loads: number;
  readonly moves: number;
  readonly changes: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly frames: ReadonlyMap<string, FrameView>;
}

/** The picture an input was made on, and whether the phone still holds the tab. */
interface Held extends Picture {
  readonly holds: () => boolean;
}

export type RemoteKey = keyof typeof KEYS;

/** Places and lengths are in CSS pixels of the picture's page. */
export type RemoteInput =
  | { readonly kind: "tap"; readonly x: number; readonly y: number }
  | {
      readonly kind: "scroll";
      readonly x: number;
      readonly y: number;
      readonly right: number;
      readonly down: number;
    }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "key"; readonly key: RemoteKey };

type InputOf<K extends RemoteInput["kind"]> = Extract<RemoteInput, { kind: K }>;

/**
 * What became of an input. "unheard" went to the page, which did not show in time that it heard
 * it, so it counts for nothing, and the page may have taken it. The others were not sent, but for
 * what of a text went before: "not-ready" is a page that does not draw or answer, "old-picture" and
 * "other-tab" ask for a new picture, and the last two ask for a tap first. "agents-tab" is a tab the
 * agent drives, and "tap-first" one whose focus is in another site's frame that no tap put it in.
 * "no-control" is a phone that holds the tab no more, as one that left while the page drew.
 * "altered" is a text that went in, and that its field did not take as it is.
 */
export type RemoteAnswer =
  | "sent"
  | "altered"
  | "unheard"
  | "not-ready"
  | "old-picture"
  | "other-tab"
  | "agents-tab"
  | "tap-first"
  | "no-control";

// Each key's name for Electron, its number for a page that reads one, and the character it types.
const KEYS = {
  Enter: { electron: "Enter", number: 13, text: "\r" },
  Tab: { electron: "Tab", number: 9 },
  Backspace: { electron: "Backspace", number: 8 },
  ArrowUp: { electron: "Up", number: 38 },
  ArrowDown: { electron: "Down", number: 40 },
  ArrowLeft: { electron: "Left", number: 37 },
  ArrowRight: { electron: "Right", number: 39 },
} as const;

/**
 * What the tab shows now, for the picture about to be made of it, or nothing when it cannot tell.
 * Taken before the picture, so a page that moves on in between makes the picture an old one.
 */
export async function markPicture(page: WebContents): Promise<Picture | undefined> {
  if (page.isDestroyed()) return undefined;
  try {
    const { loads, moves, changes } = followedOf(page);
    const at = { tab: page.id, application: tabOwners.ownerOf(page.id), turns: turnsOf(page) };
    const [view, frames] = await Promise.all([viewOf(page), framesNow(page)]);
    return { ...at, loads, moves, changes, ...view, frames };
  } catch (cause) {
    if (cause instanceof NotReady) return undefined;
    throw cause;
  }
}

/**
 * Why `page` is no longer what `made` shows, as far as the input on it needs. A tap needs a page with
 * no change since, Enter one that moved on nowhere, and the rest only the same document.
 */
function movedOn(page: WebContents, made: Picture, needs: "loads" | "moves" | "changes") {
  if (page.isDestroyed()) return "not-ready";
  if (made.tab !== page.id || made.application !== tabOwners.ownerOf(page.id)) return "other-tab";
  // What the person sent before Hand back or the agent's turn is no answer to what came of it.
  if (made.turns !== turnsOf(page)) return "old-picture";
  return made[needs] === followedOf(page)[needs] ? undefined : "old-picture";
}

/** Why an input made on `made` may not go to `page` now, asked with nothing between it and the input. */
const refusal = (page: WebContents, made: Held, needs: "loads" | "moves" | "changes") =>
  made.holds() ? movedOn(page, made, needs) : "no-control";

const needsOf = (key: RemoteKey) => (key === "Enter" ? "moves" : "loads");

/** Why `key`, struck on the picture `made`, may not go to `page` now, or nothing when it may. */
export const keyRefused = (page: WebContents, made: Picture, key: RemoteKey) =>
  movedOn(page, made, needsOf(key));

/** Whether the page has the size and the scroll of `made`. */
async function looksAs(page: WebContents, made: Picture): Promise<boolean> {
  const { left, top, width, height } = await viewOf(page);
  const sized = width === made.width && height === made.height;
  return sized && left === made.left && top === made.top;
}

/**
 * Tells the page it has the focus and waits until it drew, as a page out of sight hears nothing
 * before, and Chromium finds a tap's frame by what the page drew last.
 */
async function readies(page: WebContents): Promise<void> {
  const params = { enabled: true };
  await send(page, { method: "Emulation.setFocusEmulationEnabled", params });
  await drawn(page, await mainFrameOf(page));
}

/** What a picture made before an input of the phone's shows may be elsewhere now, or gone. */
const changes = (page: WebContents) => void (followedOf(page).changes += 1);

/** Sends each of `commands` in its order, and says whether the page answered them all in time. */
async function goes(page: WebContents, ...commands: Command[]) {
  const answers = await Promise.allSettled(commands.map((command) => send(page, command)));
  changes(page);
  return answers.every(({ status }) => status === "fulfilled") ? "sent" : "unheard";
}

const OUTSIDE: Point = { x: -1, y: -1 };

async function tap(page: WebContents, made: Held, { x, y }: InputOf<"tap">) {
  const onPicture = x >= 0 && y >= 0 && x < made.width && y < made.height;
  if (!onPicture || !(await looksAs(page, made))) return "old-picture";
  const { frame, place, passes } = await frameAt(page, { x, y });
  await drawn(page, frame);
  const tapped = frame.session === undefined ? undefined : await documentIn(page, frame);
  const heard = await listens(page, frame, ["pointerdown", "mousedown"]);
  const moved = await scrolledUnder(page, made.frames, passes);
  if (moved || !(await looksAs(page, made))) return "old-picture";
  const refused = refusal(page, made, "changes");
  if (refused !== undefined) return refused;
  const mouse = (type: string, where: Point) => {
    const params = { type, ...where, button: "left", clickCount: 1 };
    return { method: "Input.dispatchMouseEvent", params, session: frame.session };
  };
  let waits = true;
  const answer = await countsOnceHeard(page, "mouseDown", () => {
    const done = starts(page, mouse("mousePressed", place));
    void Promise.allSettled([done]).then(() => (waits = false));
    return { heard: heard(), done };
  });
  // What the page does on the click comes after the release, so the press counts by then. A page
  // that has yet to hear an unheard press would click late, on whatever is there by then.
  const release = answer === "unheard" && waits ? OUTSIDE : place;
  await Promise.allSettled([send(page, mouse("mouseReleased", release))]);
  const typesThere = answer === "sent" && tapped !== undefined && made.holds();
  followedOf(page).tapped = typesThere ? { document: tapped, turns: made.turns } : undefined;
  changes(page);
  return answer;
}

async function scroll(page: WebContents, made: Held, input: InputOf<"scroll">) {
  const { x, y, right, down } = input;
  const refused = refusal(page, made, "loads");
  if (refused !== undefined) return refused;
  // Chromium takes the place in the page's own pixels, and how far in the screen's units.
  const zoom = page.getZoomFactor();
  const params = { type: "mouseWheel", x, y, deltaX: right * zoom, deltaY: down * zoom };
  return goes(page, { method: "Input.dispatchMouseEvent", params });
}

interface Stroke {
  readonly key: string;
  readonly code?: string;
  readonly number?: number | undefined;
  readonly text?: string;
}

/** Presses and releases a key in `frame` through its own session, which counts as no press. */
function strikes(page: WebContents, { session }: Frame, stroke: Stroke) {
  const { text, number: windowsVirtualKeyCode, ...rest } = stroke;
  const key = { ...rest, windowsVirtualKeyCode };
  const method = "Input.dispatchKeyEvent";
  return goes(
    page,
    { method, params: { type: "keyDown", text, ...key }, session },
    { method, params: { type: "keyUp", ...key }, session },
  );
}

async function press(page: WebContents, made: Held, { key }: InputOf<"key">) {
  const needs = needsOf(key);
  const frame = await focusedFrame(page);
  await drawn(page, frame);
  const { electron: keyCode, ...stroke } = KEYS[key];
  if (frame.session !== undefined) {
    // Electron's key never reaches this frame, and it would count.
    const untapped = await tapFirst(page, frame);
    const refused = refusal(page, made, needs) ?? agentsTab(page) ?? untapped;
    if (refused !== undefined) return refused;
    return strikes(page, frame, { key, code: key, ...stroke });
  }
  const heard = await listens(page, frame, ["keydown"]);
  const refused = refusal(page, made, needs);
  if (refused !== undefined) return refused;
  const answer = await countsOnceHeard(page, "keyDown", () => {
    // Electron tells of this one before the call ends.
    page.sendInputEvent({ type: "keyDown", keyCode });
    return { heard: heard(), done: Promise.resolve() };
  });
  changes(page);
  if (page.isDestroyed()) return answer;
  // A field sends its form on the character of Enter, so none follows a key nobody heard. It is
  // part of a key that was pressed, so it goes also when the phone's connection ended since.
  const typed = answer === "sent" && key === "Enter";
  if (typed && movedOn(page, made, "loads") === undefined)
    page.sendInputEvent({ type: "char", keyCode });
  page.sendInputEvent({ type: "keyUp", keyCode });
  return answer;
}

/** Text raises no press that could take the tab from the agent, so it waits for a tap that does. */
const agentsTab = (page: WebContents) => (agentDrivesTab(page) ? "agents-tab" : undefined);

/** What a person types for one site must not go to a frame of another's that took the focus itself. */
async function tapFirst(page: WebContents, frame: Frame) {
  if (frame.session === undefined) return undefined;
  return (await tappedIn(page, frame)) ? undefined : "tap-first";
}

// A longer text goes in at once, as a page takes some milliseconds for each key.
const MOST_KEYS = 40;
const LINE_ENDS = /[\r\n\u2028\u2029]+/u;
// A space presses the button that has the focus and a tab leaves the field, so none goes as a key.
const NO_KEY = /[\s\p{C}]/u;

/** The key that types `character`, with its number where a keyboard has one for it. */
function strokeOf(character: string): Stroke {
  const plain = /^[a-z0-9]$/iu.test(character);
  const number = plain ? character.toUpperCase().charCodeAt(0) : undefined;
  return { key: character, text: character, number };
}

/** Puts `text` in the field with the focus, with no key. */
function inserts(page: WebContents, { session }: Frame, text: string) {
  // No key tells the app that they typed here.
  markStarted(page);
  return goes(page, { method: "Input.insertText", params: { text }, session });
}

/** The field with the focus, and what stands before its caret, or all of it where the field does not
 * say where that is, as one for an email address. */
const CARET = `const caret = () => {
    let one = document.activeElement;
    while (one?.shadowRoot?.activeElement) one = one.shadowRoot.activeElement;
    const presses = /^(button|checkbox|color|file|image|radio|range|reset|submit)$/;
    const says = one?.tagName === "TEXTAREA" || (one?.tagName === "INPUT" && !presses.test(one.type));
    const at = says ? one.selectionStart : null;
    return { one, at, before: says ? one.value.slice(0, at ?? one.value.length) : undefined };
  };`;
// Only how long it is stays there, as it can be a password.
const BEGINS = `() => {
  ${CARET}
  const { one, before } = caret();
  globalThis.typedInto = { one, length: before?.length };
}`;
const KEEPS = `(text) => {
  ${CARET}
  const was = globalThis.typedInto;
  const { one, at, before } = caret();
  if (was?.one !== one) return false;
  if (before === undefined || was.length === undefined) return true;
  if (before.length < was.length + text.length) return false;
  return at === null ? before.includes(text) : before.endsWith(text);
}`;

/**
 * Whether `text` went in right before the caret of the field BEGINS saw in `typedIn`. What was there
 * before can end the same way, so it has to have grown. A field that cannot say has kept it, and one
 * that lost the focus has not.
 */
async function keeps(page: WebContents, typedIn: Frame, text: string): Promise<boolean> {
  try {
    const frame = await focusedFrame(page);
    if (frame.id !== typedIn.id) return false;
    const args = [text.replaceAll(/\r\n?/gu, "\n")];
    const asked = { script: KEEPS, args, gives: "value" } as const;
    return (await inFrame(page, frame, asked)).value !== false;
  } catch (cause) {
    if (cause instanceof NotReady) return true;
    throw cause;
  }
}

async function types(page: WebContents, made: Held, input: InputOf<"text">) {
  const frame = await focusedFrame(page);
  await drawn(page, frame);
  const field = await fieldIn(page, frame);
  // The end of a line typed into a field of one line sends its form.
  const lines = input.text.split(LINE_ENDS).filter((line) => line !== "");
  const text = field === "lines" ? input.text : lines.join(" ");
  const keyed = field !== "none" && text.length <= MOST_KEYS && !LINE_ENDS.test(text);
  // The phone counts a line end the field does not take, and would take back a letter for it.
  const whole = text === input.text;
  if (text === "") return whole ? "sent" : "altered";
  await inFrame(page, frame, { script: BEGINS, gives: "value" });
  for (const part of keyed ? text : [text]) {
    // What a letter does may put the focus elsewhere, and the page's own session types there too.
    const focused = await focusedFrame(page);
    const untapped = await tapFirst(page, focused);
    const refused = refusal(page, made, "loads") ?? agentsTab(page) ?? untapped;
    if (refused !== undefined) return refused;
    textEndsPresses(page);
    const answer =
      keyed && !NO_KEY.test(part)
        ? await strikes(page, focused, strokeOf(part))
        : await inserts(page, focused, part);
    if (answer !== "sent") return answer;
  }
  return whole && (await keeps(page, frame, text)) ? "sent" : "altered";
}

/** Sends `input` once the page is ready for it, or says why not. */
async function answerTo(page: WebContents, made: Held, input: RemoteInput): Promise<RemoteAnswer> {
  const needs = input.kind === "key" ? needsOf(input.key) : "loads";
  const refused = refusal(page, made, input.kind === "tap" ? "changes" : needs);
  if (refused !== undefined) return refused;
  try {
    await readies(page);
    if (input.kind === "tap") return await tap(page, made, input);
    if (input.kind === "scroll") return await scroll(page, made, input);
    if (input.kind === "key") return await press(page, made, input);
    return await types(page, made, input);
  } catch (cause) {
    if (cause instanceof NotReady) return "not-ready";
    throw cause;
  }
}

/** The phone holds `page` no more, so the next one types in no frame that it did not tap itself. */
export function forgetTap(page: WebContents): void {
  followedOf(page).tapped = undefined;
}

const last = new WeakMap<WebContents, Promise<unknown>>();

/**
 * Sends the phone's `input`, made on the picture `made`, to `page`, after every one before it, and
 * says what became of it. `holds` says whether the phone still holds the tab, and is asked again
 * right before each press, key and letter: a phone that left meanwhile presses nothing more.
 */
export async function remotePress(
  page: WebContents,
  made: Picture,
  input: RemoteInput,
  holds: () => boolean,
): Promise<RemoteAnswer> {
  const before = last.get(page);
  const answer = Promise.allSettled([before]).then(() => answerTo(page, { ...made, holds }, input));
  last.set(page, answer);
  return answer;
}
