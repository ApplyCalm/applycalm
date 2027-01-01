// The scripts that development and packaged builds put beside main.js.
import { join } from "node:path";

/** Bundles `entry` into `outdir` as `naming`: one CommonJS file, as such a script cannot import. */
const bundlePreload = (entry: string, outdir: string, naming: string) =>
  Bun.build({
    entrypoints: [entry],
    outdir,
    naming,
    target: "node",
    format: "cjs",
    external: ["electron"],
  });

export function sideBundles(desktop: string, outdir: string) {
  const harness = join(desktop, "../../packages/harness-bridge/src");
  const bundle = (naming: string, ...entrypoints: string[]) =>
    Bun.build({ entrypoints, outdir, naming, target: "node", format: "esm" });
  return [
    bundle("search-plugin.js", join(harness, "opencode/search-plugin.ts")),
    bundle("[name].js", join(harness, "pi/prompt.ts"), join(harness, "pi/own-extension.ts")),
    bundle("person-read.js", join(harness, "tools/person-read.ts")),
    bundle("document-read.js", join(desktop, "src/main/document-read.ts")),
    bundlePreload(join(desktop, "src/preload/preload.ts"), outdir, "preload.cjs"),
    // The only script the app runs in a site's page, in a world of its own.
    bundlePreload(
      join(desktop, "../../packages/browser-engine/src/press-reader.ts"),
      outdir,
      "press-reader.cjs",
    ),
  ];
}
