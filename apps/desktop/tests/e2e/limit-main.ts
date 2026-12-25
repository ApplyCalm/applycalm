// The app's own main process of wake-main.ts, whose answer to one call of the page fails, never
// comes or is made up once the page says so on its console. No test can break the workspace under
// a running app, or wait hours for a tool to tell of its limits again.
import { app, ipcMain } from "electron";
import { ANSWERS, FAILS } from "./wake-words.ts";

interface Answers {
  readonly channel: string;
  /** What each call gets, which waits for ever without one. */
  readonly answer?: unknown;
}

function answers({ channel, answer }: Answers) {
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel, () => answer ?? new Promise(() => undefined));
}

app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message.startsWith(FAILS)) ipcMain.removeHandler(message.slice(FAILS.length));
    if (message.startsWith(ANSWERS)) answers(JSON.parse(message.slice(ANSWERS.length)));
  });
});

await import("./wake-main.ts");
