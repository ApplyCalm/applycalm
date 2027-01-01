// The app's own main process of wake-main.ts, whose answer to one call of the page fails, never
// comes, comes late or is made up once the page says so on its console. No test can break the workspace under
// a running app, or wait hours for a tool to tell of its limits again.
import { writeFileSync } from "node:fs";
import { app, ipcMain } from "electron";
import { ANSWERS, askedAt, FAILS, GIVES, HOLDS } from "./wake-words.ts";

interface Answers {
  readonly channel: string;
  /** What each call gets, which waits for ever without one. */
  readonly answer?: unknown;
  /** The file that says so once the next call gets it. */
  readonly from?: string;
}

type Handler = Parameters<typeof ipcMain.handle>[1];

/** What the app itself answers on each channel, kept as wake-main.ts sets it up. */
const own = new Map<string, Handler>();
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, handler) => {
  own.set(channel, handler);
  handle(channel, handler);
};

function answers({ channel, answer, from }: Answers) {
  ipcMain.removeHandler(channel);
  handle(channel, () => answer ?? new Promise(() => undefined));
  if (from !== undefined) writeFileSync(from, "");
}

interface Held extends Answers {
  /** The file that says this process holds the answer from now on. */
  readonly at: string;
}

/** What gives each held answer, by its channel. */
const held = new Map<string, () => void>();

function holds({ at, channel, ...made }: Held) {
  const given = Promise.withResolvers<void>();
  held.set(channel, given.resolve);
  ipcMain.removeHandler(channel);
  handle(channel, async (event, ...args: unknown[]) => {
    writeFileSync(askedAt(at), "");
    await given.promise;
    return "answer" in made ? made.answer : own.get(channel)?.(event, ...args);
  });
  writeFileSync(at, "");
}

app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message.startsWith(FAILS)) ipcMain.removeHandler(message.slice(FAILS.length));
    if (message.startsWith(ANSWERS)) answers(JSON.parse(message.slice(ANSWERS.length)));
    if (message.startsWith(HOLDS)) holds(JSON.parse(message.slice(HOLDS.length)));
    if (message.startsWith(GIVES)) held.get(message.slice(GIVES.length))?.();
  });
});

await import("./wake-main.ts");
