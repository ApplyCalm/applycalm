// The app's own main process, which writes down when it keeps the computer awake and when it hides
// its window. A hidden run has no close button, no icon in the Dock and no full screen, and no test
// turns the owner's Tailscale on, so each happens when the page says so on its console. What listens
// on Tailscale's address does so on this computer's own. A page's own window.close() goes past the
// window's close event.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { app, powerMonitor, powerSaveBlocker } from "electron";
import { standInForTailscale, TAILSCALE_HERE } from "../tailscale-here.ts";
import { CLOSE, DOCK, FULL, HAPPENED, LEFT, SHUTS, TAILSCALE } from "./close-words.ts";

standInForTailscale();

const happened = (what: string) =>
  appendFileSync(join(env["APPLYCALM_USER_DATA"] ?? "", HAPPENED), `${what}\n`);

powerSaveBlocker.start = (type) => {
  happened(type);
  return 1;
};
powerSaveBlocker.stop = () => {
  happened("may sleep");
  return true;
};

app.on("browser-window-created", (_event, window) => {
  window.hide = () => happened("hidden");
  const cues = new Map<string, () => unknown>([
    [DOCK, () => app.emit("activate")],
    [CLOSE, () => window.close()],
    // Linux alone lets an app hold a shutdown, by the event that Electron hands on.
    [SHUTS, () => powerMonitor.emit("shutdown", { preventDefault: () => happened("holds") })],
    [
      FULL,
      () => {
        window.isFullScreen = () => true;
        window.setFullScreen = () => happened("leaves the full screen");
      },
    ],
    [
      LEFT,
      () => {
        window.isFullScreen = () => false;
        window.emit("leave-full-screen");
      },
    ],
    [TAILSCALE, () => (env["APPLYCALM_PHONE_ADDRESSES"] = `127.0.0.1 ${TAILSCALE_HERE}`)],
  ]);
  window.webContents.on("console-message", ({ message }) => cues.get(message)?.());
});

await import(new URL("../../dist/app-test/main.js", import.meta.url).href);
