// Prints a CV of print-cvs.ts to a PDF in real Electron, for the tests that read or show one.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CvTemplate } from "@applycalm/resume-engine/templates";
import { freshFolder } from "./app.ts";
import type { PrintCvName } from "./print-cvs.ts";

const here = dirname(fileURLToPath(import.meta.url));
const electron: unknown = createRequire(join(here, "..", "..", "package.json"))("electron");

/** The PDF that print-host.ts prints from the CV of this name in this template, in real Electron. */
export async function printed(
  name: PrintCvName,
  template: CvTemplate = "clean-classic",
): Promise<Uint8Array> {
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const output = join(freshFolder(`print-${name}-${template}`), "cv.pdf");
  // The tests run on Electron's Node, and the print needs Electron itself.
  const { ELECTRON_RUN_AS_NODE: _asNode, ...env } = process.env;
  const child = spawn(electron, [join(here, "print-host.ts"), name, template, output], {
    stdio: ["ignore", "ignore", "pipe"],
    env,
  });
  let errors = "";
  child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
  const code = await new Promise<number | null>((done) => child.once("exit", done));
  assert.equal(code, 0, errors);
  return new Uint8Array(readFileSync(output));
}
