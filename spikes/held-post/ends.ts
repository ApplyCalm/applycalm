// Holds a form's POST in onBeforeRequest, ends it one way or another, then releases it, and prints
// what the session's events said of it. In `redirect` mode the server answers the POST with a 307.
//   bunx electron ends.ts <leave | again | stop | close | redirect>
// The window is never shown, so the run takes no focus.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { argv } from "node:process";
import { app, BrowserWindow, session, type Session, type WebContents } from "electron";

const mode = argv[2] ?? "leave";
const PARTITION = "held-post-ends";
const received: string[] = [];
const held = new Map<number, (answer: { cancel: boolean }) => void>();
const released = new Set<number>();

const say = (step: string, what: unknown) =>
  console.log(`${mode} ${step}: ${JSON.stringify(what)}`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pathOf = (url: string) => new URL(url).pathname;

const FORM = `<!doctype html><title>Form</title><body>
<form method="post" action="${mode === "redirect" ? "/moved" : "/sent"}">
<input name="first" value="Rana"></form>
<script>window.sendIt = () => document.forms[0].requestSubmit();</script></body>`;

function serve(request: IncomingMessage, response: ServerResponse) {
  const path = (request.url ?? "/").split("?")[0] ?? "/";
  if (request.method !== "POST") {
    response.end(path === "/form" ? FORM : "<!doctype html><title>Elsewhere</title>");
    return;
  }
  received.push(path);
  request.resume();
  if (path === "/moved") response.writeHead(307, { location: "/sent" });
  response.end(path === "/moved" ? "" : "<!doctype html><title>Sent</title>");
}

function listen(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer(serve);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });
}

/** Holds each form POST of a page, once: a request already released goes through. */
function watch(tabs: Session): void {
  tabs.webRequest.onBeforeRequest((details, callback) => {
    const { id, method, resourceType } = details;
    say("before", { id, path: pathOf(details.url), method, resourceType });
    if (method !== "POST" || resourceType !== "mainFrame" || released.has(id)) {
      callback({});
      return;
    }
    held.set(id, callback);
  });
  tabs.webRequest.onBeforeRedirect((details) =>
    say("redirect", { id: details.id, to: pathOf(details.redirectURL) }),
  );
  tabs.webRequest.onErrorOccurred((details) =>
    say("error", { id: details.id, path: pathOf(details.url), error: details.error }),
  );
  tabs.webRequest.onCompleted((details) =>
    say("completed", { id: details.id, path: pathOf(details.url), status: details.statusCode }),
  );
}

/** Ends the held request as `mode` says; `redirect` leaves it to the release. */
async function end(page: WebContents, port: number): Promise<void> {
  if (mode === "leave") await page.loadURL(`http://127.0.0.1:${port}/elsewhere`);
  // The page's own executeJavaScript waits for its load to end, which a held POST never lets.
  if (mode === "again") await page.mainFrame.executeJavaScript("window.sendIt()");
  if (mode === "stop") page.stop();
  if (mode === "close") page.close();
  await wait(1500);
  say("ended", { held: [...held.keys()], closed: page.isDestroyed() });
}

function releaseAll(): void {
  for (const [id, answer] of held) {
    released.add(id);
    answer({ cancel: false });
  }
  held.clear();
}

async function run(): Promise<void> {
  const port = await listen();
  watch(session.fromPartition(PARTITION));
  const page = new BrowserWindow({ show: false, webPreferences: { partition: PARTITION } })
    .webContents;
  page.on("did-fail-load", (_event, code, description) =>
    say("did-fail-load", { code, description }),
  );
  await page.loadURL(`http://127.0.0.1:${port}/form`);
  await page.executeJavaScript("window.sendIt()");
  await wait(1000);
  say("held", { held: [...held.keys()], loading: page.isLoading() });
  await end(page, port);
  releaseAll();
  await wait(2000);
  say("after release", { received, page: page.isDestroyed() ? "closed" : page.getURL() });
  app.quit();
}

if (process.platform === "darwin") app.setActivationPolicy("accessory");
// Closing the only window would quit the app before `close` mode reaches the release.
app.on("window-all-closed", () => undefined);
// A top-level await before "ready" holds the ready event back, so the run starts from it.
app.once("ready", () => void run());
