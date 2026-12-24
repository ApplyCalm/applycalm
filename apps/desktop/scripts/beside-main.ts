// The files that every build of the app keeps beside its main process and the main process reads.
import { cpSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { copyCvFonts } from "./cv-fonts.ts";
import { writePlaybooks } from "./playbooks.ts";

const TRAY = join(dirname(fileURLToPath(import.meta.url)), "..", "packaging", "tray");

export function writeBesideMain(outdir: string): void {
  copyCvFonts(outdir);
  // The pictures of the icon that stands for the app with its window closed (app-icon.ts).
  cpSync(TRAY, join(outdir, "tray"), { recursive: true });
  writePlaybooks(outdir);
}
