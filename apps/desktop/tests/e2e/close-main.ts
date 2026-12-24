// The app's own main process, which writes down when it keeps the computer awake and when it hides
// its window. A hidden run has no close button and no icon in the Dock, so both are pressed when the
// page says so on its console. A page's own window.close() goes past the window's close event.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { app, BrowserWindow, powerSaveBlocker } from "electron";
import { CLOSE, DOCK, HAPPENED } from "./close-words.ts";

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
});
app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message === DOCK) app.emit("activate");
    if (message === CLOSE) BrowserWindow.getAllWindows()[0]?.close();
  });
});

await import(join(import.meta.dirname, "../../dist/app/main.js"));
