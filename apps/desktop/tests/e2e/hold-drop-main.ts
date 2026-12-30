// The app's own main process, which holds its answer when the page takes a message out of the list
// of those put aside, as a slow disk would, until the page says "let-go" on its console.
import { join } from "node:path";
import { app, ipcMain } from "electron";
import { STASH_CHANNELS } from "../../src/shared/message-stash.ts";

const { promise: released, resolve: release } = Promise.withResolvers<void>();
app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message === "let-go") release();
  });
});

const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, answer) =>
  handle(channel, async (event, ...asked: readonly unknown[]) => {
    if (channel === STASH_CHANNELS.drop) await released;
    return await answer(event, ...asked);
  });

await import(join(import.meta.dirname, "../../dist/app-test/main.js"));
