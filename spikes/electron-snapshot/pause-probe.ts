// Finds why a paused cross-site iframe never loads through Electron's debugger,
// without Playwright. Logs the CDP events and Electron's frame events per mode.
//   bunx electron pause-probe.ts <nopause|resume|resume-micro|resume-late|resume-next|replay|replay-next|replay-nochildpause|never>
import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, WebContentsView } from "electron";
import { startSites } from "./site.ts";

const here = dirname(fileURLToPath(import.meta.url));
const mode = process.argv.at(-1) ?? "";
const runDir = join(here, "runs", "pause-probe");
mkdirSync(runDir, { recursive: true });
app.setPath("userData", join(runDir, "userdata"));
if (process.platform === "darwin") app.setActivationPolicy("accessory");
const logFile = join(runDir, `${mode}.log`);
rmSync(logFile, { force: true });
const t0 = Date.now();
const log = (line: string) => appendFileSync(logFile, `${Date.now() - t0} ${line}\n`);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The commands Playwright 1.65.1 sends to a new frame session, in its order.
const playwrightSetup = (childPause: boolean): [string, object][] => [
  ["Page.enable", {}],
  ["Page.getFrameTree", {}],
  ["Log.enable", {}],
  ["Page.setLifecycleEventsEnabled", { enabled: true }],
  ["Runtime.enable", {}],
  ["Page.addScriptToEvaluateOnNewDocument", { source: "", worldName: "__probe_utility__" }],
  ["Network.enable", {}],
  ["Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: childPause, flatten: true }],
  ["Emulation.setEmulatedMedia", { media: "" }],
  ["Runtime.runIfWaitingForDebugger", {}],
];

async function main() {
  const sites = await startSites();
  // Show the window without taking the owner's focus, as main.ts does.
  const window = new BrowserWindow({
    width: 900,
    height: 700,
    show: false,
    title: `pause probe: ${mode}`,
  });
  window.showInactive();
  const view = new WebContentsView({
    webPreferences: {
      partition: "persist:applycalm-pause-probe",
      sandbox: true,
      contextIsolation: true,
    },
  });
  window.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 900, height: 700 });
  const contents = view.webContents;

  contents.on("did-start-navigation", (details) => {
    log(`electron did-start-navigation main=${details.isMainFrame} ${details.url}`);
  });
  contents.on("did-frame-navigate", (_e, url, code, _text, isMainFrame) => {
    log(`electron did-frame-navigate main=${isMainFrame} ${code} ${url}`);
  });
  contents.on("did-frame-finish-load", (_e, isMainFrame) => {
    log(`electron did-frame-finish-load main=${isMainFrame}`);
  });
  contents.session.webRequest.onCompleted((details) => {
    log(`electron request completed ${details.statusCode} ${details.method} ${details.url}`);
  });

  await contents.loadURL("about:blank");
  const debuggee = contents.debugger;
  debuggee.attach("1.3");
  const send = (method: string, params: object, sessionId?: string) =>
    debuggee.sendCommand(method, params, sessionId).then(
      (value: unknown) => {
        log(
          `< ${sessionId?.slice(0, 8) ?? "tab"} ${method} ok ${JSON.stringify(value).slice(0, 200)}`,
        );
        return value;
      },
      (cause: unknown) => {
        log(`< ${sessionId?.slice(0, 8) ?? "tab"} ${method} ERR ${String(cause).slice(0, 120)}`);
      },
    );

  debuggee.on("message", (_e, method: string, params: any, sessionId: string) => {
    const who = sessionId === "" ? "tab" : sessionId.slice(0, 8);
    if (method === "Target.attachedToTarget") {
      const child: string = params.sessionId;
      log(
        `! ${who} attached ${child.slice(0, 8)} ${params.targetInfo.type} wait=${params.waitingForDebugger} url=${params.targetInfo.url}`,
      );
      void onChild(child);
      return;
    }
    if (
      /^(Network\.(requestWillBeSent|responseReceived|loadingFailed)|Page\.(frameNavigated|frameStartedLoading|frameStoppedLoading|frameAttached|lifecycleEvent|loadEventFired)|Runtime\.executionContextCreated|Target\.)/.test(
        method,
      )
    ) {
      log(`! ${who} ${method} ${JSON.stringify(params).slice(0, 220)}`);
    }
  });

  async function onChild(child: string) {
    if (mode === "resume") void send("Runtime.runIfWaitingForDebugger", {}, child);
    if (mode === "resume-micro") {
      await Promise.resolve();
      void send("Runtime.runIfWaitingForDebugger", {}, child);
    }
    if (mode === "resume-next" || mode === "replay-next")
      await new Promise((resolve) => setImmediate(resolve));
    if (mode === "resume-next") void send("Runtime.runIfWaitingForDebugger", {}, child);
    if (mode === "resume-late") {
      await sleep(1000);
      void send("Runtime.runIfWaitingForDebugger", {}, child);
      await sleep(2000);
      void send("Runtime.runIfWaitingForDebugger", {}, child);
    }
    if (mode === "replay" || mode === "replay-next" || mode === "replay-nochildpause") {
      for (const [method, params] of playwrightSetup(mode !== "replay-nochildpause"))
        void send(method, params, child);
    }
    if (mode !== "nopause") {
      await sleep(4000);
      await send("Page.getFrameTree", {}, child);
    }
  }

  await send("Page.enable", {});
  await send("Network.enable", {});
  await send("Target.setAutoAttach", {
    autoAttach: true,
    waitForDebuggerOnStart: mode !== "nopause",
    flatten: true,
  });

  const outcome = await Promise.race([
    contents.loadURL(sites.formUrl).then(
      () => "loaded",
      (cause: unknown) => `failed: ${String(cause)}`,
    ),
    sleep(8000).then(() => "timed out after 8 s"),
  ]);
  log(`RESULT ${mode}: ${outcome}`);
  log(`frames: ${JSON.stringify(contents.mainFrame.frames.map((frame) => frame.url))}`);
  await sleep(500);
  await sites.close();
  console.log(`${mode}: ${outcome}`);
}

void app
  .whenReady()
  .then(main)
  .then(
    () => app.exit(0),
    (cause: unknown) => {
      console.error(cause);
      app.exit(1);
    },
  );
setTimeout(() => {
  console.error("pause-probe.ts: no result after 30 s");
  app.exit(2);
}, 30_000).unref();
