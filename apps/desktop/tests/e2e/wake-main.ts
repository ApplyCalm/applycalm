// The app's own main process, on a computer that wakes when the page says so on its console, as no
// test puts the owner's computer to sleep.
import { join } from "node:path";
import { app, powerMonitor } from "electron";
import { WAKES } from "./wake-words.ts";

app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message === WAKES) powerMonitor.emit("resume");
  });
});

await import(join(import.meta.dirname, "../../dist/app-test/main.js"));
