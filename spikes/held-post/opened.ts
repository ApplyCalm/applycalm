// Compares what a form sent to a new window carries to another site, as the page sends it, as
// ApplyCalm would send it again from its postBody, and as a held POST of the new window released.
//   bunx electron opened.ts <allow | resend | hold>
// The target site keeps a SameSite=Strict and a SameSite=Lax cookie. No window is ever shown.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { argv } from "node:process";
import { app, BrowserWindow, session, type Session, type WebContents } from "electron";

const mode = argv[2] ?? "allow";
const PARTITION = "held-post-opened";
const HIDDEN = { show: false, webPreferences: { partition: PARTITION } };
const say = (step: string, what: unknown) =>
  console.log(`${mode} ${step}: ${JSON.stringify(what)}`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The page at 127.0.0.1 posts to the other site, localhost, in a new window. */
const formPage = (target: number) => `<!doctype html><title>Form</title><body>
<form method="post" action="http://localhost:${target}/sent" target="_blank">
<input name="first" value="Rana"></form>
<script>window.sendIt = () => document.forms[0].requestSubmit();</script></body>`;

function serveTarget(request: IncomingMessage, response: ServerResponse) {
  if (request.url === "/set") {
    response.setHeader("set-cookie", ["strict=1; SameSite=Strict", "lax=1; SameSite=Lax"]);
    response.end("<!doctype html><title>Set</title>");
    return;
  }
  const { cookie, origin, referer } = request.headers;
  const site = request.headers["sec-fetch-site"];
  say("target got", { method: request.method, cookie, origin, referer, site });
  request.resume();
  response.end("<!doctype html><title>Sent</title>");
}

function listen(serve: (request: IncomingMessage, response: ServerResponse) => void) {
  return new Promise<number>((resolve) => {
    const server = createServer(serve);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });
}

const blobOf = (part: object): string | undefined =>
  "blobUUID" in part && typeof part.blobUUID === "string" ? part.blobUUID : undefined;

/** Opens the new window as asked, or sends its form again from a window of ApplyCalm's own. */
function opens(page: WebContents, tabs: Session): void {
  page.setWindowOpenHandler((details) => {
    const body = details.postBody;
    if (mode !== "resend" || body === undefined)
      return { action: "allow", overrideBrowserWindowOptions: HIDDEN };
    void (async () => {
      const postData = await Promise.all(
        body.data.map(async (part) => {
          const id = blobOf(part);
          return id === undefined
            ? part
            : { type: "rawData" as const, bytes: await tabs.getBlobData(id) };
        }),
      );
      const child = new BrowserWindow(HIDDEN).webContents;
      await child.loadURL(details.url, {
        postData,
        extraHeaders: `Content-Type: ${body.contentType}`,
      });
    })();
    return { action: "deny" };
  });
}

/** In `hold` mode, holds the new window's POST for a second, then lets it go. */
function holds(tabs: Session): void {
  tabs.webRequest.onBeforeRequest((details, callback) => {
    if (mode !== "hold" || details.method !== "POST") {
      callback({});
      return;
    }
    say("held", { resourceType: details.resourceType, parts: details.uploadData?.length });
    setTimeout(() => callback({ cancel: false }), 1000);
  });
}

async function run(): Promise<void> {
  const target = await listen(serveTarget);
  const port = await listen((_request, response) => response.end(formPage(target)));
  const tabs = session.fromPartition(PARTITION);
  holds(tabs);
  const page = new BrowserWindow(HIDDEN).webContents;
  await page.loadURL(`http://localhost:${target}/set`);
  say(
    "cookies",
    (await tabs.cookies.get({})).map((cookie) => cookie.name),
  );
  opens(page, tabs);
  await page.loadURL(`http://127.0.0.1:${port}/form`);
  await page.executeJavaScript("window.sendIt()");
  await wait(3000);
  app.quit();
}

if (process.platform === "darwin") app.setActivationPolicy("accessory");
// A top-level await before "ready" holds the ready event back, so the run starts from it.
app.once("ready", () => void run());
