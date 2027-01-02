// Draws the pages of one PDF in Electron's main process for draw-run.ts, whose tests run on
// Electron's Node and so have no window. Takes the PDF, the folder of the hidden page's files and
// the JSON file to write: each page as pdfPage gives it with the share of it that is dark, then
// what comes after the last page.
import { readFileSync, writeFileSync } from "node:fs";
import { app, BrowserWindow, nativeImage, protocol } from "electron";
import { SCHEME } from "../../src/main/app-address.ts";
import { pdfPage } from "../../src/main/pdf-page.ts";

const [pdf, files, output] = process.argv.slice(-3);
// A pixel of the bitmap has four bytes. Ink is dark in each colour, and its second is green.
const DARK = 128;

if (process.platform === "darwin") app.setActivationPolicy("accessory");
app.on("window-all-closed", () => undefined);
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function darkShare(jpeg: string): number {
  const bitmap = nativeImage.createFromBuffer(Buffer.from(jpeg, "base64")).toBitmap();
  let dark = 0;
  for (let at = 1; at < bitmap.length; at += 4) if ((bitmap[at] ?? 255) < DARK) dark += 1;
  return dark / (bitmap.length / 4);
}

async function draw(): Promise<void> {
  if (pdf === undefined || files === undefined || output === undefined)
    throw new Error("Give the PDF, the folder of the page's files and the JSON path");
  const bytes = new Uint8Array(readFileSync(pdf));
  const drawn: unknown[] = [];
  for (let page = 1; ; page += 1) {
    const one = await pdfPage({ files, pdf: bytes, page });
    drawn.push(typeof one === "string" ? one : { ...one, dark: darkShare(one.jpeg) });
    if (typeof one === "string") break;
  }
  if (BrowserWindow.getAllWindows().length > 0) throw new Error("A window that drew stays open");
  writeFileSync(output, JSON.stringify(drawn));
}

void app
  .whenReady()
  .then(draw)
  .then(
    () => app.exit(0),
    (error: unknown) => {
      console.error(error);
      app.exit(1);
    },
  );
