// Holds a form's POST in onBeforeRequest and releases it later, as Send it would (ARCHITECTURE §4.4).
//   bunx electron main.ts <same-window | frame | leave | new-window> [hold ms]
// Prints one line per step. The window is never shown, so the run takes no focus.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { argv } from "node:process";
import { app, BrowserWindow, session, type Session, type WebContents } from "electron";

const mode = argv[2] ?? "same-window";
const holdMs = Number(argv[3] ?? "5000");
const PARTITION = "held-post-spike";
const CV = "CV-BYTES-0123456789";
const received: { path: string; bytes: number; file: boolean; field: boolean }[] = [];
let held: ((answer: { cancel: boolean }) => void) | undefined;

const say = (step: string, what: unknown) =>
  console.log(`${mode} ${step}: ${JSON.stringify(what)}`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The file goes in as a page's script puts it, by DataTransfer, so its part is a blob.
const formPage = (target: string) => `<!doctype html><title>Form</title><body>
<form method="post" action="/sent" enctype="multipart/form-data" target="${target}">
<input name="first" value="Rana"><input type="file" name="cv"></form>
<script>
window.sendIt = () => {
  const files = new DataTransfer();
  files.items.add(new File(["${CV}"], "cv.pdf", { type: "application/pdf" }));
  document.querySelector("input[type=file]").files = files.files;
  document.forms[0].requestSubmit();
};
</script></body>`;

async function serve(request: IncomingMessage, response: ServerResponse, framePort: () => number) {
  const path = (request.url ?? "/").split("?")[0] ?? "/";
  if (request.method === "POST") {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const text = Buffer.concat(chunks).toString("latin1");
    const bytes = Buffer.byteLength(text, "latin1");
    received.push({ path, bytes, file: text.includes(CV), field: text.includes("Rana") });
    response.end(`<!doctype html><title>Sent</title><p>sent</p>`);
    return;
  }
  if (path === "/framed") {
    response.end(
      `<!doctype html><iframe name="f" src="http://localhost:${framePort()}/form"></iframe>`,
    );
    return;
  }
  response.end(formPage(mode === "new-window" ? "_blank" : "_self"));
}

function listen(framePort: () => number): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer((request, response) => void serve(request, response, framePort));
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });
}

async function seen(page: WebContents) {
  const frames = page.mainFrame.framesInSubtree;
  const forms = await Promise.all(
    frames.map((frame) => frame.executeJavaScript("document.forms.length")),
  );
  return { url: page.getURL(), loading: page.isLoading(), frames: frames.map((f) => f.url), forms };
}

/** Holds the form's POST, then releases it, after the person left the page when `leave`. */
async function holdThenRelease(page: WebContents, port: number, leave: boolean) {
  const start =
    mode === "frame" ? `http://127.0.0.1:${port}/framed` : `http://127.0.0.1:${port}/form`;
  await page.loadURL(start);
  await wait(500);
  const frame =
    mode === "frame" ? page.mainFrame.frames.find((f) => f.name === "f") : page.mainFrame;
  await frame!.executeJavaScript("window.sendIt()");
  await wait(holdMs);
  say("while held", {
    held: held !== undefined,
    received: received.length,
    page: await seen(page),
  });
  if (leave) await page.loadURL(`http://127.0.0.1:${port}/elsewhere`);
  held?.({ cancel: false });
  held = undefined;
  await wait(2000);
  say("after release", { received, page: await seen(page) });
}

// Electron 45.4.1's types give a postBody only raw data and file parts, but a file a page
// attached by script arrives as a blob part.
const blobOf = (part: object): string | undefined =>
  "blobUUID" in part && typeof part.blobUUID === "string" ? part.blobUUID : undefined;

/** Sends a form for a new window again from its postBody, the file's blob read as bytes. */
function resendOpened(page: WebContents, tabs: Session) {
  page.setWindowOpenHandler((details) => {
    const body = details.postBody;
    say(
      "open",
      body?.data.map((part) => part.type),
    );
    if (body === undefined) return { action: "deny" };
    void (async () => {
      const postData = await Promise.all(
        body.data.map(async (part) => {
          const id = blobOf(part);
          return id === undefined
            ? part
            : { type: "rawData" as const, bytes: await tabs.getBlobData(id) };
        }),
      );
      const child = new BrowserWindow({ show: false, webPreferences: { partition: PARTITION } });
      await child.webContents.loadURL(details.url, {
        postData,
        extraHeaders: `Content-Type: ${body.contentType}`,
      });
      say("sent again", { received, url: child.webContents.getURL() });
    })();
    return { action: "deny" };
  });
}

if (process.platform === "darwin") app.setActivationPolicy("accessory");
// A top-level await before "ready" holds the ready event back, so the run starts from it.
async function run(): Promise<void> {
  let framePort = 0;
  const port = await listen(() => framePort);
  framePort = await listen(() => port);
  const tabs = session.fromPartition(PARTITION);
  tabs.webRequest.onBeforeRequest((details, callback) => {
    const form =
      details.method === "POST" && ["mainFrame", "subFrame"].includes(details.resourceType);
    if (!form || mode === "new-window") {
      callback({});
      return;
    }
    say("held", {
      type: details.resourceType,
      parts: details.uploadData?.map((part) => (part.blobUUID ? "blob" : "bytes")),
    });
    held = callback;
  });
  const page = new BrowserWindow({ show: false, webPreferences: { partition: PARTITION } })
    .webContents;
  if (mode === "new-window") {
    resendOpened(page, tabs);
    await page.loadURL(`http://127.0.0.1:${port}/form`);
    await page.executeJavaScript("window.sendIt()");
    await wait(4000);
  } else await holdThenRelease(page, port, mode === "leave");
  app.quit();
}
app.once("ready", () => void run());
