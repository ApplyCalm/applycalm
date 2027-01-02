// Prints one CV in Electron's main process for print-cv.e2e.ts, which runs on Electron's Node and
// so has no window of its own. Takes the name of a CV in print-cvs.ts, the template to print it in
// and the PDF file to write.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app } from "electron";
import { templateOf } from "@applycalm/resume-engine/templates";
import { readCvFonts } from "../../src/main/cv-fonts.ts";
import { printCv } from "../../src/main/print-cv.ts";
import { isPrintCvName, PRINT_CVS } from "./print-cvs.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const fromUi = createRequire(join(desktop, "..", "..", "packages", "ui", "package.json"));
const [name, template, output] = process.argv.slice(-3);

if (process.platform === "darwin") app.setActivationPolicy("accessory");
// The print window is the only one, and closing it must not end the run before the file is written.
app.on("window-all-closed", () => undefined);

async function print(): Promise<void> {
  if (name === undefined || output === undefined || !isPrintCvName(name))
    throw new Error("Give the name of a CV in print-cvs.ts, its template and the PDF path");
  const fonts = await readCvFonts((face) =>
    join(dirname(fromUi.resolve(`${face.from}/400.css`)), "files", face.file),
  );
  writeFileSync(
    output,
    await printCv({ ...PRINT_CVS[name], template: templateOf(template) }, fonts),
  );
}

void app
  .whenReady()
  .then(print)
  .then(
    () => app.exit(0),
    (error: unknown) => {
      console.error(error);
      app.exit(1);
    },
  );
