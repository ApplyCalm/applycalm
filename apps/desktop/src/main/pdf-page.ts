// Draws one page of a PDF as a picture for a phone (ARCHITECTURE §8). A PDF can come from anywhere,
// so PDF.js reads it in a hidden, sandboxed window of its own, whose session reaches no address.
import { extname } from "node:path";
import { BrowserWindow, session, type Session } from "electron";
import { Schema } from "effect";
import { type DrawnPage, PageDrawing } from "../shared/pdf-page.ts";
import { SCHEME } from "./app-address.ts";
import { assetPath, CONTENT_TYPES, readAsset } from "./asset-path.ts";

// No "persist:" prefix, so the session keeps nothing on disk.
const DRAW_SESSION = "pdf-page";
const ADDRESS = `${SCHEME}://pdf-page/`;
/** A phone waits 30 seconds, and the CV may have to be printed first. */
const DRAW_MS = 15_000;
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

export interface PageAsked {
  /** The folder of the hidden page's own files. */
  readonly files: string;
  readonly pdf: Uint8Array;
  /** The first page is 1. */
  readonly page: number;
}

const parseDrawing = Schema.decodeUnknownSync(PageDrawing);

/** The session of the hidden window, which reaches the files it is served and nothing else. */
function drawSession(): Session {
  const of = session.fromPartition(DRAW_SESSION);
  of.webRequest.onBeforeRequest((details, answer) => {
    answer({ cancel: !details.url.startsWith(ADDRESS) && !details.url.startsWith("blob:") });
  });
  of.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  of.setPermissionCheckHandler(() => false);
  return of;
}

/** Answers the hidden page: its own files, the PDF, and a place to post what it drew. */
const serve =
  ({ files, pdf }: PageAsked, took: (posted: unknown) => void) =>
  async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/drawing") {
      took(await request.json());
      return new Response(null, { status: 204 });
    }
    if (pathname === "/file.pdf") return new Response(Buffer.from(pdf));
    const file = assetPath(files, pathname);
    const type = file && CONTENT_TYPES[extname(file)];
    const body = file && type ? await readAsset(file) : undefined;
    if (!type || body === undefined) return new Response(null, { status: 404 });
    return new Response(body, {
      headers: { "content-type": type, "content-security-policy": POLICY },
    });
  };

function drawWindow(of: Session): BrowserWindow {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      session: of,
      spellcheck: false,
      // The window is never shown, and PDF.js waits for its frames.
      backgroundThrottling: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-frame-navigate", (event) => event.preventDefault());
  return window;
}

async function drawn(asked: PageAsked): Promise<PageDrawing> {
  const of = drawSession();
  const window = drawWindow(of);
  const { promise, resolve, reject } = Promise.withResolvers<unknown>();
  const late = setTimeout(
    () => reject(new Error("Drawing the PDF's page took too long.")),
    DRAW_MS,
  );
  window.webContents.once("render-process-gone", (_event, { reason }) =>
    reject(new Error(`The window that draws a PDF's page is gone: ${reason}`)),
  );
  of.protocol.handle(SCHEME, serve(asked, resolve));
  try {
    const [posted] = await Promise.all([
      promise,
      window.loadURL(`${ADDRESS}index.html?page=${String(asked.page)}`),
    ]);
    return parseDrawing(posted);
  } finally {
    clearTimeout(late);
    // Nothing of the PDF is needed any more, and a page that hangs would never close by itself.
    window.destroy();
    of.protocol.unhandle(SCHEME);
  }
}

/**
 * Page `page` of `pdf` as a picture, or why there is none. One is drawn at a time, as the session
 * of the window answers for one PDF.
 */
export async function pdfPage(asked: PageAsked): Promise<DrawnPage | "noPage" | "unreadable"> {
  const drawing = await drawn(asked);
  if (typeof drawing === "object" && "failed" in drawing) throw new Error(drawing.failed);
  return drawing;
}
