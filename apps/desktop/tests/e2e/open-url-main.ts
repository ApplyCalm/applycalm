// The app's own main process, handed links as macOS hands them, in Electron's open-url event. The
// system itself opens a link only in an installed app, and would bring it to the front. A word
// --open-url=<link> comes before the app is ready, as when the link started it, and a page asks for
// the next with a line on its console.
import { join } from "node:path";
import { app } from "electron";

const AT_START = "--open-url=";
const ASK = "open-url ";

const hand = (link: string): void => {
  let taken = false;
  app.emit("open-url", { preventDefault: () => (taken = true) }, link);
  // Electron opens the link elsewhere unless the app says it took it.
  if (!taken) throw new Error("The app left the link to the system");
};

app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    if (message.startsWith(ASK)) hand(message.slice(ASK.length));
  });
});

await import(join(import.meta.dirname, "../../dist/app/main.js"));
if (app.isReady()) throw new Error("The app was ready before the link came");
for (const word of process.argv) if (word.startsWith(AT_START)) hand(word.slice(AT_START.length));
