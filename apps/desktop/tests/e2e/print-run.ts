// Prints a CV of print-cvs.ts to a PDF in real Electron, for the tests that read or show one.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CvTemplate } from "@applycalm/resume-engine/templates";
import { freshFolder } from "./app.ts";
import { runsInElectron } from "./electron-host.ts";
import type { PrintCvName } from "./print-cvs.ts";

/** The PDF that print-host.ts prints from the CV of this name in this template, in real Electron. */
export async function printed(
  name: PrintCvName,
  template: CvTemplate = "clean-classic",
): Promise<Uint8Array> {
  const output = join(freshFolder(`print-${name}-${template}`), "cv.pdf");
  await runsInElectron("print-host.ts", name, template, output);
  return new Uint8Array(readFileSync(output));
}
