// The app under test. One window, shown without taking the focus, with a field and a button.
// The page asks the main process to echo what was typed. The app quits when its window closes.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain } from "electron";

const here = dirname(fileURLToPath(import.meta.url));
// The test names the folder, so the app keeps its profile inside the project.
const outDir = process.env["APPLYCALM_SPIKE_OUT"] ?? "";
if (outDir === "") {
  console.error("APPLYCALM_SPIKE_OUT is not set");
  app.exit(2);
}
app.setPath("userData", join(outDir, "userdata"));
if (process.platform === "darwin") app.setActivationPolicy("accessory");

ipcMain.handle("spike:echo", (_event, value: unknown) => {
  if (typeof value !== "string" || value.length > 100) throw new Error("echo takes a short string");
  return `${value}, from Electron ${process.versions.electron}`;
});

function openWindow() {
  const window = new BrowserWindow({
    width: 480,
    height: 240,
    show: false,
    title: "ApplyCalm e2e spike",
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

app.on("window-all-closed", () => app.quit());
// A top-level await of whenReady() hangs an ES module main file, so chain it.
void app
  .whenReady()
  .then(openWindow)
  .catch((cause: unknown) => {
    console.error(cause);
    app.exit(1);
  });
