// The colour scheme the person chose for a tab's pages: Light or Dark over the app's own, as T3
// Code's preview has it (ARCHITECTURE §4.5). A scheme is the debugger's to set, and one debugger
// serves a tab, so the look takes it when no agent reads the tab and hands it to the relay when
// one does. A picture of the page comes through whoever holds it. Tested on a real tab in
// apps/desktop/tests/e2e/tab-look.e2e.ts.
import { Schema } from "effect";
import type { Debugger, WebContents } from "electron";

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

/** The look the person chose for the tab, System when none. */
export const lookOf = (page: WebContents): Look => looks.get(page) ?? "system";

/** The scheme the tab's page is told: empty for System, which is no scheme of the tab's own. */
export const schemeOf = (page: WebContents): string => looks.get(page) ?? "";

/**
 * Tells the tab's page its scheme as it is now. A frame is told nothing: one from another site
 * follows the page that frames it, by Chromium's own rule. A send fails when the debugger went
 * to another holder before its answer came, and nothing is then left to tell. Any other failure
 * rises.
 */
async function tell(page: WebContents, holding: Holding): Promise<void> {
  const media = { features: [{ name: "prefers-color-scheme", value: schemeOf(page) }] };
  try {
    await holding.debuggee.sendCommand("Emulation.setEmulatedMedia", media);
  } catch (cause) {
    if (holdings.get(page) === holding) throw cause;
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
 * the app's own appearance again, and the look holds no debugger.
 */
export async function setLook(page: WebContents, look: Look): Promise<void> {
  if (look === "system") looks.delete(page);
  else looks.set(page, look);
  const holding = holdings.get(page);
  if (holding === undefined) return keep(page);
  if (look === "system" && !holding.relay) return letGo(page);
  await tell(page, holding);
}

/** The relay takes the tab's debugger. The page hears its look again at once, with no gap. */
export function relayTakes(page: WebContents): void {
  letGo(page);
  const holding = take(page, true);
  if (looks.has(page)) void tell(page, holding);
}

/** Whether the relay holds the tab's debugger now. */
export function relayHolds(page: WebContents): boolean {
  const holding = holdings.get(page);
  return holding !== undefined && holding.relay && holding.debuggee.isAttached();
}

/** The relay lets the tab's debugger go, and the look takes it back at once when one is chosen. */
export function relayLeaves(page: WebContents): void {
  const holding = holdings.get(page);
  if (holding === undefined || !holding.relay) return;
  holdings.delete(page);
  detachQuietly(page, holding.debuggee);
  void keep(page);
}

const readShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }));

/**
 * A picture of the tab's page as it is drawn now, a PNG in base64, for the app to show in the
 * page's place under a menu (DESIGN.md). It comes through whoever holds the debugger, and
 * through the look for the length of the call when nothing does.
 */
export async function pictureOf(page: WebContents): Promise<string> {
  const holding = holdings.get(page) ?? take(page, false);
  try {
    const shot = await holding.debuggee.sendCommand("Page.captureScreenshot", { format: "png" });
    return readShot(shot).data;
  } catch (cause) {
    // The debugger went to another holder before the picture came, so that holder is asked.
    if (holdings.get(page) === holding) throw cause;
    return pictureOf(page);
  } finally {
    // Only the debugger this call asked is let go, never one a later call took for itself.
    if (!looks.has(page) && holdings.get(page) === holding) letGo(page);
  }
}
