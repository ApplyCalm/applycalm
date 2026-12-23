// Hangs the page of a hidden window that `recoverWindow` watches, in real Electron, and ends with 0
// once the page is back. Its argument is the folder for Electron's own data.
import assert from "node:assert/strict";
import { once } from "node:events";
import { app, BrowserWindow } from "electron";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { recoverWindow } from "../../src/main/window-recovery.ts";

const [folder] = process.argv.slice(2);
assert.ok(folder !== undefined);
app.setPath("userData", folder);
// The page draws nothing the owner sees and takes no focus (AGENTS.md, rule 1).
if (process.platform === "darwin") app.setActivationPolicy("accessory");

async function hang(): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { backgroundThrottling: false },
  });
  const page = window.webContents;
  await window.loadURL("data:text/html,<title>Orchard Lane</title>");
  const said: string[] = [];
  recoverWindow(window, await startMainI18n("en"), (why) => said.push(why));
  await page.executeJavaScript("setTimeout(() => { for (;;); }, 0)");
  // Chromium counts from an input the page owes an answer.
  page.sendInputEvent({ type: "keyDown", keyCode: "a" });
  await once(page, "did-finish-load");
  assert.equal(page.isCrashed(), false);
  assert.equal(await page.executeJavaScript("document.title"), "Orchard Lane");
  assert.equal(said.length, 1);
  assert.match(said[0] ?? "", /as the page did not answer$/);
}

void app
  .whenReady()
  .then(hang)
  .then(
    () => app.exit(0),
    (error: unknown) => {
      console.error(error);
      app.exit(1);
    },
  );
