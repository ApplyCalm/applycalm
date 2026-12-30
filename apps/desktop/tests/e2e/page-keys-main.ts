// The app's own main process, with a person's keys for the pages of its browser. A key sent over the
// DevTools port skips Electron's before-input-event, so a page of app-shortcuts.e2e.ts asks for its
// next press by a line on its console, and it comes as one from the keyboard does.
import { join } from "node:path";
import { app } from "electron";

const ASK = /^press (\S+) ?(\S*)$/;

app.on("web-contents-created", (_event, page) => {
  page.on("console-message", ({ message }) => {
    const [, keyCode, held] = ASK.exec(message) ?? [];
    if (keyCode === undefined) return;
    const mod: "meta" | "control" = process.platform === "darwin" ? "meta" : "control";
    const modifiers = held === "mod" ? [mod] : [];
    // A keyboard sends the held key by itself first, and its release last.
    for (const alone of modifiers) page.sendInputEvent({ type: "keyDown", keyCode: alone });
    page.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    // A box takes a key as text, and sends its form, only by this one.
    if (held === "typed") page.sendInputEvent({ type: "char", keyCode });
    page.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    for (const alone of modifiers) page.sendInputEvent({ type: "keyUp", keyCode: alone });
  });
});

await import(join(import.meta.dirname, "../../dist/app-test/main.js"));
