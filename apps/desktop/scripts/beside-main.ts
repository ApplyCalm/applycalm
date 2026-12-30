// The files that every build of the app keeps beside its main process and the main process reads.
import { cpSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CV_FACES } from "../src/main/cv-fonts.ts";
import { copyCvFonts } from "./cv-fonts.ts";
import { writePlaybooks } from "./playbooks.ts";

const TRAY = join(dirname(fileURLToPath(import.meta.url)), "..", "packaging", "tray");

/** Takes away what an earlier build left in `folder` and this one did not write. */
function keepOnly(folder: string, written: readonly string[]): void {
  for (const name of readdirSync(folder))
    if (!written.includes(name)) rmSync(join(folder, name), { recursive: true });
}

export function writeBesideMain(outdir: string): void {
  copyCvFonts(outdir);
  keepOnly(
    join(outdir, "fonts"),
    CV_FACES.map(({ file }) => file),
  );
  // The pictures of the icon that stands for the app with its window closed (app-icon.ts).
  cpSync(TRAY, join(outdir, "tray"), { recursive: true });
  keepOnly(join(outdir, "tray"), readdirSync(TRAY));
  writePlaybooks(outdir);
}

if (import.meta.main) {
  const [outdir] = process.argv.slice(2);
  if (outdir === undefined) throw new Error("Name the folder of the main process.");
  writeBesideMain(outdir);
}
