import { BrowserWindow, session, type Session, type WebPreferences } from "electron";
import { Schema } from "effect";
import { cvHtml, type FontFile, type PrintableCv } from "@applycalm/resume-engine/print";
import { marginsOf } from "@applycalm/resume-engine/print-looks";
import type { SheetScale } from "../shared/cv-sheet.ts";

// No "persist:" prefix, so the print session keeps nothing on disk.
const PRINT_SESSION = "cv-print";

// An A4 page is 210 mm by 297 mm, which is 794 by 1123 CSS pixels.
const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

const parseLayout = Schema.decodeUnknownSync(
  Schema.Struct({ cssContentSize: Schema.Struct({ height: Schema.Number }) }),
);
const parseShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }));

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

/** A hidden window with no script, in the print session, showing the CV's page and its fonts. */
async function cvWindow(
  cv: PrintableCv,
  fonts: readonly FontFile[],
  drawing: Pick<WebPreferences, "offscreen"> = {},
): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    show: false,
    width: A4_WIDTH,
    useContentSize: true,
    webPreferences: {
      ...drawing,
      javascript: false,
      sandbox: true,
      session: printSession(),
      spellcheck: false,
    },
  });
  try {
    const page = Buffer.from(cvHtml(cv, fonts)).toString("base64");
    await window.loadURL(`data:text/html;base64,${page}`);
    return window;
  } catch (error) {
    await closed(window);
    throw error;
  }
}

/** The CV printed to PDF in a hidden window with no script, from a page that holds its fonts. */
export async function printCv(cv: PrintableCv, fonts: readonly FontFile[]): Promise<Uint8Array> {
  const window = await cvWindow(cv, fonts);
  try {
    const pdf = await window.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: false,
    });
    return new Uint8Array(pdf);
  } finally {
    await closed(window);
  }
}

/**
 * A PNG picture of the CV's whole page at `scale`, as a data address, drawn in the same hidden
 * window. Its ground is clear, so the sheet's paper colour shows behind the text. The page runs no
 * script, so DevTools measures it and takes the picture.
 */
export async function sheetPicture(
  cv: PrintableCv,
  fonts: readonly FontFile[],
  scale: SheetScale,
): Promise<string> {
  // Chromium rounds a line to whole pixels of its window's own density, whatever density DevTools
  // sets after. An offscreen window has the picture's, so no line comes out paler than its colour.
  const window = await cvWindow(cv, fonts, { offscreen: { deviceScaleFactor: scale } });
  try {
    // On screen the page has no @page margins, so the picture takes the print margins as padding.
    await window.webContents.insertCSS(`body { padding: ${marginsOf(cv.template)}; }`);
    const devtools = window.webContents.debugger;
    devtools.attach("1.3");
    try {
      await devtools.sendCommand("Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
      // A clip beyond the window shifts a right-to-left page, so the window takes the CV's height.
      const viewport = (height: number) =>
        devtools.sendCommand("Emulation.setDeviceMetricsOverride", {
          width: A4_WIDTH,
          height,
          deviceScaleFactor: scale,
          mobile: false,
        });
      await viewport(A4_HEIGHT);
      const layout = parseLayout(await devtools.sendCommand("Page.getLayoutMetrics"));
      await viewport(Math.ceil(layout.cssContentSize.height));
      const shot = parseShot(
        await devtools.sendCommand("Page.captureScreenshot", { format: "png" }),
      );
      return `data:image/png;base64,${shot.data}`;
    } finally {
      devtools.detach();
    }
  } finally {
    await closed(window);
  }
}
