// The app's own main process of wake-main.ts, whose answer to one call of the page fails once the
// page says so on its console, as no test can break the workspace under a running app.
import { app, ipcMain } from "electron";
import { FAILS } from "./wake-words.ts";

app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message.startsWith(FAILS)) ipcMain.removeHandler(message.slice(FAILS.length));
  });
});

await import("./wake-main.ts");
