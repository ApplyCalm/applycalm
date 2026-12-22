// The colour scheme the person chose for a tab's pages: Light or Dark over the app's own, as T3
// Code's preview has it (ARCHITECTURE §4.5). A scheme is the debugger's to set, and one debugger
// serves a tab, so the look takes it when no agent reads the tab and hands it to the relay when
// one does. A picture of the page comes through whoever holds it. Tested on a real tab in
// apps/desktop/tests/e2e/tab-look.e2e.ts.
import { once } from "node:events";
import { Schema } from "effect";
import type { Debugger, WebContents } from "electron";
import { afterBoxes } from "./boxes.ts";
import { paramsToTab } from "./scheme.ts";

const MEDIA = "Emulation.setEmulatedMedia";
// In place of a process number, for a page whose renderer has crashed.
const NONE = -1;

export type Look = "system" | "light" | "dark";

/** Who holds a tab's debugger: the look itself, or the relay while an agent's reader is connected. */
interface Holding {
  readonly relay: boolean;
  readonly debuggee: Debugger;
}

const looks = new WeakMap<WebContents, "light" | "dark">();
const holdings = new WeakMap<WebContents, Holding>();
// Tabs whose debugger this file is detaching itself, so the detach is not taken for Chromium's.
const quiet = new WeakSet<WebContents>();
const watched = new WeakSet<WebContents>();
// The media command Playwright last sent the page through the relay of a holding. Chromium keeps
// only the features of the last command, so a look told later goes with the rest of this one.
const asked = new WeakMap<Holding, unknown>();
// How many pictures are on their way through a holding, so none lets it go under another.
const shots = new WeakMap<Holding, number>();
// Holdings whose session Chromium ended itself, as it does when the tab closes.
const ended = new WeakSet<Holding>();
// Holdings the relay let go of while a box of the page's kept their debugger attached.
const leaving = new WeakSet<Holding>();
// A command with no effect, which a page that lives answers and one that is closing refuses.
const ANSWERS = "Page.getLayoutMetrics";

/** The look the person chose for the tab, System when none. */
export const lookOf = (page: WebContents): Look => looks.get(page) ?? "system";

/** The scheme the tab's page is told: empty for System, which is no scheme of the tab's own. */
const schemeOf = (page: WebContents): string => looks.get(page) ?? "";

/**
 * What the relay sends the page's own session as the parameters of Playwright's command: its
 * media with the tab's scheme in place of Playwright's, and any other command as it came.
 */
export function toPage(page: WebContents, method: string, params: unknown): unknown {
  const holding = holdings.get(page);
  if (method === MEDIA && holding?.relay === true) asked.set(holding, params);
  return paramsToTab(method, params, schemeOf(page));
}

/**
 * Tells the tab's page its scheme as it is now. A frame is told nothing: one from another site
 * follows the page that frames it, by Chromium's own rule. A send fails when the debugger went
 * to another holder before its answer came, and that holder is then told. It fails too when the
 * page's renderer crashed, as the next one takes its place, and that one is then told. Any other
 * failure rises.
 */
async function tell(page: WebContents, holding: Holding): Promise<void> {
  const alone = { features: [{ name: "prefers-color-scheme", value: "" }] };
  const media = paramsToTab(MEDIA, asked.get(holding) ?? alone, schemeOf(page));
  // The renderer the telling goes to, and none when the page has crashed.
  const renderer = page.isCrashed() ? NONE : page.getOSProcessId();
  try {
    await holding.debuggee.sendCommand(MEDIA, media);
  } catch (cause) {
    const now = holdings.get(page);
    if (now === undefined) return;
    if (now === holding && page.getOSProcessId() === renderer) throw cause;
    await tell(page, now);
  }
}

function detachQuietly(page: WebContents, debuggee: Debugger): void {
  quiet.add(page);
  try {
    debuggee.detach();
  } finally {
    quiet.delete(page);
  }
}

/** The look lets go of the tab's debugger, when it holds it. */
function letGo(page: WebContents): void {
  const holding = holdings.get(page);
  if (holding === undefined || holding.relay) return;
  holdings.delete(page);
  detachQuietly(page, holding.debuggee);
}

/**
 * Chromium may close a debugger's session itself. The holding is then over, and the look takes
 * the debugger again, in a turn of its own so nothing attaches from inside the detach.
 */
function watch(page: WebContents, debuggee: Debugger): void {
  if (watched.has(page)) return;
  watched.add(page);
  debuggee.on("detach", () => {
    if (quiet.has(page)) return;
    const holding = holdings.get(page);
    if (holding !== undefined) ended.add(holding);
    holdings.delete(page);
    setImmediate(() => void keep(page));
  });
}

/** Attaches the tab's debugger for the relay, or for the look. */
function take(page: WebContents, relay: boolean): Holding {
  const debuggee = page.debugger;
  debuggee.attach("1.3");
  watch(page, debuggee);
  const holding = { relay, debuggee };
  holdings.set(page, holding);
  return holding;
}

/** Holds the tab's look when the person chose one and nothing holds the tab's debugger. */
async function keep(page: WebContents): Promise<void> {
  if (!looks.has(page) || holdings.has(page) || page.isDestroyed()) return;
  await tell(page, take(page, false));
}

/**
 * Sets the look of the tab's pages, and ends once the page is told. With System the page is told
 * the app's own appearance again, and the look holds no debugger. A debugger taken from outside
 * while the telling is on its way ends the call, and the page is told one turn later.
 */
export async function setLook(page: WebContents, look: Look): Promise<void> {
  if (look === "system") looks.delete(page);
  else looks.set(page, look);
  const holding = holdings.get(page);
  if (holding === undefined) return keep(page);
  if (look === "system" && !holding.relay) return letGo(page);
  await tell(page, holding);
}

/**
 * The relay takes the tab's debugger. One the look holds goes to the relay as it is, still
 * attached, so the page keeps its scheme with no gap and no attach can fail half-way. So does one
 * the last relay has yet to let go of, which then stays with this one.
 */
export function relayTakes(page: WebContents): void {
  const held = holdings.get(page);
  if (held !== undefined && (!held.relay || leaving.has(held))) {
    holdings.set(page, { relay: true, debuggee: held.debuggee });
    return;
  }
  const holding = take(page, true);
  if (looks.has(page)) void tell(page, holding);
}

/** Whether the relay holds the tab's debugger now. */
export function relayHolds(page: WebContents): boolean {
  const holding = holdings.get(page);
  if (holding === undefined || leaving.has(holding)) return false;
  return holding.relay && holding.debuggee.isAttached();
}

/**
 * The relay lets the tab's debugger go, once the page's boxes have gone (afterBoxes), unless
 * another holder took it by then. The look takes it back at once when one is chosen.
 */
export function relayLeaves(page: WebContents): void {
  const holding = holdings.get(page);
  if (holding === undefined || !holding.relay) return;
  leaving.add(holding);
  afterBoxes(page, () => {
    if (holdings.get(page) !== holding) return;
    holdings.delete(page);
    detachQuietly(page, holding.debuggee);
    void keep(page);
  });
}

const readShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }));

/**
 * The picture through `debuggee`, or none when the page's renderer goes first. A capture left on
 * its way then would answer only when a page next draws, long after it was asked for.
 *
 * A tab that is closing lets a debugger attach until it is gone, and a picture asked of it ends
 * the whole app. It refuses any other command, so each picture asks one first, also through a
 * debugger that another picture or a look attached a moment ago.
 */
async function shotThrough(page: WebContents, debuggee: Debugger): Promise<string | undefined> {
  const stop = new AbortController();
  try {
    const gone = once(page, "render-process-gone", { signal: stop.signal });
    const capture = debuggee
      .sendCommand(ANSWERS)
      .then(() => debuggee.sendCommand("Page.captureScreenshot", { format: "png" }));
    const shot: unknown = await Promise.race([capture, gone.then(() => undefined)]);
    return shot === undefined ? undefined : readShot(shot).data;
  } finally {
    stop.abort();
  }
}

/**
 * A picture of the tab's page as it is drawn now, a PNG in base64, for the app to show in the
 * page's place under a menu (DESIGN.md). It comes through whoever holds the debugger, and
 * through the look for the length of the call when nothing does. A page whose renderer crashed
 * draws nothing, and a tab that is closing or closed has no page, so none of them has a picture,
 * and one on its way as the renderer goes gives none.
 */
export async function pictureOf(page: WebContents): Promise<string | undefined> {
  if (page.isDestroyed() || page.isCrashed()) return undefined;
  // A chosen look that nothing holds is in the turn after Chromium ended the tab's session. The
  // tab may be closing, so nothing attaches for a picture, and the look takes it back a turn on.
  if (looks.has(page) && !holdings.has(page)) return undefined;
  const holding = holdings.get(page) ?? take(page, false);
  shots.set(holding, (shots.get(holding) ?? 0) + 1);
  try {
    return await shotThrough(page, holding.debuggee);
  } catch (cause) {
    if (holdings.get(page) === holding) throw cause;
    if (ended.has(holding)) return undefined;
    // The app's own move took the debugger from this holder, so the next one is asked.
    return pictureOf(page);
  } finally {
    const left = (shots.get(holding) ?? 1) - 1;
    shots.set(holding, left);
    // Only the debugger this call asked is let go, never one a later call took for itself, and
    // not while another picture is on its way through it.
    if (left === 0 && !looks.has(page) && holdings.get(page) === holding) letGo(page);
  }
}
