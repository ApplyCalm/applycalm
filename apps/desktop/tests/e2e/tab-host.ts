// An Electron main of its own for snapshot.e2e.ts: the app's tab in a window that never shows,
// read through the relay. On macOS it runs as an accessory, so it never takes the focus
// (AGENTS.md, rule 1). It writes what it read to the file the test names.
import { writeFileSync } from "node:fs";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { app, BrowserWindow } from "electron";

const userData = process.env["APPLYCALM_USER_DATA"];
const address = process.env["APPLYCALM_TAB_URL"];
const resultFile = process.env["APPLYCALM_RESULT"];
if (userData === undefined || address === undefined || resultFile === undefined)
  throw new Error("tab-host needs APPLYCALM_USER_DATA, APPLYCALM_TAB_URL and APPLYCALM_RESULT");
const RESTRICTED = "www.linkedin.com";
if (process.platform === "darwin") app.setActivationPolicy("accessory");
// The tab's saved session goes in the test's own folder (AGENTS.md, rule 1).
app.setPath("userData", userData);
// A restricted site's frame comes from the local form server, and no other name resolves, so
// the host reaches no site on the internet (ENGINEERING §2.3).
app.commandLine.appendSwitch(
  "host-resolver-rules",
  `MAP ${RESTRICTED} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
);

const SIZE = { width: 1000, height: 800 };

/** Adds a frame from the restricted site, as an "Apply with LinkedIn" widget, and waits for it. */
const addWidget = (port: string) => `new Promise((loaded) => {
  const frame = document.createElement("iframe");
  frame.title = "Apply with LinkedIn";
  frame.onload = () => loaded(true);
  frame.src = "http://${RESTRICTED}:${port}/account";
  document.body.append(frame);
})`;

async function main(page: string, result: string): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const tab = openTab(window, () => undefined);
  tab.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(tab.page);
  const blank = await reader.snapshot();
  await tab.page.loadURL(page);
  const employer = await reader.snapshot();
  await tab.page.executeJavaScript(addWidget(new URL(page).port));
  const widget = await reader.snapshot();
  await reader.close();
  writeFileSync(result, `${JSON.stringify({ blank, employer, widget })}\n`);
}

// A top-level await of whenReady() hangs an ES module main file, so it is chained.
void app
  .whenReady()
  .then(() => main(address, resultFile))
  .then(
    () => app.exit(0),
    (cause: unknown) => {
      console.error(cause);
      app.exit(1);
    },
  );
