// The app's own main process, which writes down when it keeps the computer awake and when it hides
// its window. A hidden run has no close button, no icon in the Dock and no full screen, so
// each happens when the page says so on its console. A page's own window.close() goes past the
// window's close event.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { app, powerSaveBlocker } from "electron";
import { CLOSE, DOCK, FULL, HAPPENED, LEFT } from "./close-words.ts";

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
  ]);
  window.webContents.on("console-message", ({ message }) => cues.get(message)?.());
});

await import(join(import.meta.dirname, "../../dist/app/main.js"));
