// The app's own main process, handed links as macOS hands them, in Electron's open-url event. The
// system itself opens a link only in an installed app, and would bring it to the front. A word
// --open-url=<link> comes before the app is ready, as when the link started it, and a page asks for
// the next with a line on its console. It also gives a tab the keyboard when asked, and writes the
// address of each page the keyboard goes to in the file keys-at. A line can also press Enter, by
// itself or right after its link, before the page took it, press Enter or the mouse in a tab, or
// take the bookmark's copy away, so the call for it fails. The window is never shown, so Electron
// moves the keys inside it and leaves the owner's own window alone.
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app, BrowserWindow, ipcMain, type WebContents, webContents } from "electron";
import { LINK_CHANNELS } from "../../src/shared/job-link.ts";

const AT_START = "--open-url=";
const ASK = "open-url ";
const ASK_ENTER = "open-url-enter ";
const PRESS_ENTER = "press-enter";
const KEYS = "keys-to ";
const ENTER_IN = "enter-in ";
const SETTINGS_IN = "settings-in ";
const CLICK_IN = "click-in ";
const NO_COPY = "no-copy";

const hand = (link: string): void => {
  let taken = false;
  app.emit("open-url", { preventDefault: () => (taken = true) }, link);
  // Electron opens the link elsewhere unless the app says it took it.
  if (!taken) throw new Error("The app left the link to the system");
};

/** Presses Enter in `page` and writes in the file enter whether the app kept it from the page. */
const enter = (page: WebContents): void => {
  // Heard after the app's own listener, which was there first.
  page.once("before-input-event", ({ defaultPrevented }) => {
    writeFileSync(join(app.getPath("userData"), "enter"), defaultPrevented ? "stopped" : "passed");
  });
  page.sendInputEvent({ type: "keyDown", keyCode: "Enter" });
};

const tabAt = (address: string): WebContents => {
  const tab = webContents.getAllWebContents().find((page) => page.getURL() === address);
  if (tab === undefined) throw new Error(`No tab shows ${address}`);
  return tab;
};

const click = (page: WebContents): void => {
  for (const type of ["mouseDown", "mouseUp"] as const)
    page.sendInputEvent({ type, x: 2, y: 2, button: "left", clickCount: 1 });
};

/** Presses the app's shortcut for Settings in `page`. */
const askSettings = (page: WebContents): void => {
  const modifiers = [process.platform === "darwin" ? ("meta" as const) : ("control" as const)];
  page.sendInputEvent({ type: "keyDown", keyCode: ",", modifiers });
};

/** Whether a person sees the window. On Windows a hidden run has a clear one there (test-run.ts). */
const inView = (window: BrowserWindow): boolean => window.isVisible() && window.getOpacity() > 0;

const giveKeys = (address: string): void => {
  const windows = BrowserWindow.getAllWindows();
  // On Linux a tab has the keyboard only in a window that can take it, which a hidden run's can't
  // (test-run.ts). It takes it from every program there (`takeKeys` in open-link-steps.ts).
  if (process.platform === "linux") for (const window of windows) window.setFocusable(true);
  // Electron would bring a shown window forward with them.
  else if (windows.some(inView)) throw new Error("The window is shown");
  tabAt(address).focus();
};

app.on("web-contents-created", (_event, page) => {
  page.on("focus", () => {
    appendFileSync(join(app.getPath("userData"), "keys-at"), `${page.getURL()}\n`);
  });
  page.on("console-message", ({ message }) => {
    if (message.startsWith(ASK)) hand(message.slice(ASK.length));
    if (message.startsWith(ASK_ENTER)) {
      hand(message.slice(ASK_ENTER.length));
      enter(page);
    }
    if (message === PRESS_ENTER) enter(page);
    if (message.startsWith(KEYS)) giveKeys(message.slice(KEYS.length));
    if (message.startsWith(ENTER_IN)) enter(tabAt(message.slice(ENTER_IN.length)));
    if (message.startsWith(SETTINGS_IN)) askSettings(tabAt(message.slice(SETTINGS_IN.length)));
    if (message.startsWith(CLICK_IN)) click(tabAt(message.slice(CLICK_IN.length)));
    if (message === NO_COPY) ipcMain.removeHandler(LINK_CHANNELS.copyBookmark);
  });
});

await import(new URL("../../dist/app-test/main.js", import.meta.url).href);
if (app.isReady()) throw new Error("The app was ready before the link came");
for (const word of process.argv) if (word.startsWith(AT_START)) hand(word.slice(AT_START.length));
