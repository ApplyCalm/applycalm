// The packaged app's main process. Opens one window without taking the focus,
// answers one IPC call from the page, writes what it saw to result.json and quits.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain } from "electron";

const here = dirname(fileURLToPath(import.meta.url));
// run.ts names the folder. The app keeps its profile there, inside the project.
const outDir = process.env["APPLYCALM_SPIKE_OUT"] ?? "";
if (outDir === "") {
  console.error("APPLYCALM_SPIKE_OUT is not set");
  app.exit(2);
}
mkdirSync(outDir, { recursive: true });
app.setPath("userData", join(outDir, "userdata"));
if (process.platform === "darwin") app.setActivationPolicy("accessory");

const startedAt = Date.now();
const finish = (report: Record<string, unknown>, code: number) => {
  writeFileSync(join(outDir, "result.json"), `${JSON.stringify(report, null, 2)}\n`);
  app.exit(code);
};

ipcMain.handle("spike:echo", (_event, value: unknown) => {
  if (typeof value !== "string" || value.length > 100) throw new Error("echo takes a short string");
  return `${value}, from Electron ${process.versions.electron}`;
});

ipcMain.handle("spike:done", (_event, shown: unknown) => {
  finish(
    {
      shown,
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      exePath: app.getPath("exe"),
      name: app.getName(),
      electron: process.versions.electron,
      node: process.versions.node,
      readyToDoneMs: Date.now() - startedAt,
    },
    typeof shown === "string" && shown.startsWith("hello, from Electron") ? 0 : 1,
  );
});

function openWindow() {
  const window = new BrowserWindow({
    width: 480,
    height: 240,
    show: false,
    title: "ApplyCalm package spike",
    webPreferences: {
      preload: join(here, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.showInactive();
  return window.loadFile(join(here, "index.html"));
}

// A top-level await of whenReady() hangs an ES module main file, so chain it.
void app
  .whenReady()
  .then(openWindow)
  .catch((cause: unknown) => finish({ error: String(cause) }, 1));
setTimeout(() => finish({ error: "no answer from the page after 20 s" }, 2), 20_000).unref();
