// The app's own main process, whose lookups of a site's host wait until the page says so on its
// console. Each then finds an address of the public web, and nothing asks the network for it.
import { join } from "node:path";
import { app } from "electron";
import { FOUND } from "./close-words.ts";

const { promise: found, resolve } = Promise.withResolvers<void>();

app.on("session-created", (session) => {
  session.resolveHost = async () => {
    await found;
    return { endpoints: [{ address: "93.184.216.34", family: "ipv4" }] };
  };
});
app.on("browser-window-created", (_event, window) => {
  window.webContents.on("console-message", ({ message }) => {
    if (message === FOUND) resolve();
  });
});

await import(join(import.meta.dirname, "../../dist/app-test/main.js"));
