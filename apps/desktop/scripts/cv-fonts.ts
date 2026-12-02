// Copies the faces a printed CV carries into a build's `fonts` folder, beside its main process,
// which reads them from there to draw a CV's sheet (ARCHITECTURE §7, step 4).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CV_FACES } from "../src/main/cv-fonts.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
// The font packages are dependencies of the shared interface, which the page draws with too.
const fromUi = createRequire(join(desktop, "..", "..", "packages", "ui", "package.json"));

export function copyCvFonts(outdir: string): void {
  const fonts = join(outdir, "fonts");
  mkdirSync(fonts, { recursive: true });
  for (const face of CV_FACES) {
    const files = join(dirname(fromUi.resolve(`${face.from}/400.css`)), "files");
    copyFileSync(join(files, face.file), join(fonts, face.file));
  }
}
