// Puts the hidden page that draws a PDF's page for a phone into a build's `pdf-page` folder, beside
// its main process, which serves it to a window of its own (src/main/pdf-page.ts).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const from = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "pdf-page");

/** Bun.build throws when the script does not build. */
export function buildPdfPage(outdir: string): ReturnType<typeof Bun.build> {
  const folder = join(outdir, "pdf-page");
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(from, "index.html"), join(folder, "index.html"));
  return Bun.build({
    entrypoints: [join(from, "page.ts")],
    outdir: folder,
    naming: "page.js",
    target: "browser",
    format: "esm",
    minify: true,
  });
}
