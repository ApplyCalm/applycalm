// An Electron main of its own for score.ts, never shown. It opens one saved form in a tab as the
// app does, fills its required fields and writes the score. Every host leads to the saved server.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, BrowserWindow } from "electron";

const fail = (cause: unknown): void => {
  console.error(cause);
  app.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

function setting(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`score-host needs ${name}`);
  return value;
}

if (process.platform === "darwin") app.setActivationPolicy("accessory");
const [address, result] = [setting("APPLYCALM_FORM"), setting("APPLYCALM_RESULT")];
app.setPath("userData", join(dirname(result), "user-data"));
app.commandLine.appendSwitch(
  "host-resolver-rules",
  `MAP * 127.0.0.1:${setting("APPLYCALM_SAVED_PORT")}`,
);
// The saved server's certificate is made up for the run, and no other server can be reached.
app.commandLine.appendSwitch("ignore-certificate-errors");

const SIZE = { width: 1000, height: 800 };

async function score(): Promise<void> {
  const { allowLocalSites } = await import("@applycalm/browser-engine/guard/public");
  allowLocalSites([new URL(address).origin]);
  const { openTab } = await import("@applycalm/browser-engine/tab");
  const { navigateTab } = await import("@applycalm/browser-engine/navigate");
  const { pageReaderFor } = await import("@applycalm/browser-engine/snapshot");
  const { attachCv, fillRequired } = await import("./fill.ts");
  const { optionsOf, parseQuestions } = await import("./answers.ts");
  const folder = join(dirname(result), "application");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "cv.pdf"), "%PDF-1.4 made-up CV");
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  const moved = await navigateTab(page, reader, address, { kind: "job-link" });
  if (!("opened" in moved)) throw new Error(`The form did not open: ${JSON.stringify(moved)}`);
  const options = optionsOf(parseQuestions(readFileSync(setting("APPLYCALM_QUESTIONS"), "utf8")));
  const playbook = {
    status: "tested",
    allowedButtons: [],
    submitRequests: [],
    multiStep: false,
  } as const;
  const scope = { reader, folder, address, playbook, options };
  const cv = await attachCv(scope);
  const fields = await fillRequired(scope);
  writeFileSync(result, JSON.stringify([cv, ...fields]));
  await reader.close();
  window.destroy();
}

void app
  .whenReady()
  .then(score)
  .then(() => app.exit(0), fail);
