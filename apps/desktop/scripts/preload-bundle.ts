// How `desktop:build` and `desktop:dev` bundle a script that a page's sandbox runs before the page.

/** Bundles `entry` into `outdir` as `naming`: one CommonJS file, as such a script cannot import. */
export const bundlePreload = (entry: string, outdir: string, naming: string) =>
  Bun.build({
    entrypoints: [entry],
    outdir,
    naming,
    target: "node",
    format: "cjs",
    external: ["electron"],
  });
