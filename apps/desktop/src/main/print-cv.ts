import { BrowserWindow, session, type Session } from "electron";
import { cvHtml, type FontFile, type PrintableCv } from "@applycalm/resume-engine/print";

// No "persist:" prefix, so the print session keeps nothing on disk.
const PRINT_SESSION = "cv-print";

/** The session the print window loads in: the page itself, and nothing from any address. */
function printSession(): Session {
  const page = session.fromPartition(PRINT_SESSION);
  page.webRequest.onBeforeRequest((details, answer) => {
    answer({ cancel: !details.url.startsWith("data:") });
  });
  page.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  return page;
}

function closed(window: BrowserWindow): Promise<void> {
  // destroy() would leave the session's next load failing, so the window closes and is waited on.
  return new Promise((done) => {
    window.once("closed", () => done());
    window.close();
  });
}

/** The CV printed to PDF in a hidden window with no script, from a page that holds its fonts. */
export async function printCv(cv: PrintableCv, fonts: readonly FontFile[]): Promise<Uint8Array> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      javascript: false,
      sandbox: true,
      session: printSession(),
      spellcheck: false,
    },
  });
  try {
    const page = Buffer.from(cvHtml(cv, fonts)).toString("base64");
    await window.loadURL(`data:text/html;base64,${page}`);
    const pdf = await window.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: false,
    });
    return new Uint8Array(pdf);
  } finally {
    await closed(window);
  }
}
