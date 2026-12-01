// Bundles the app with Bun and packages it with electron-builder into an unpacked macOS app in
// runs/dist, with the fuses a shipped build turns off.
//   bun build.ts
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build as pack, Platform } from "electron-builder";

const here = dirname(fileURLToPath(import.meta.url));
const runs = join(here, "runs");
const stage = join(runs, "app");
const output = join(runs, "dist");
rmSync(stage, { recursive: true, force: true });
rmSync(output, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
// electron-builder and electron keep their downloads in ~/Library/Caches by default.
process.env["ELECTRON_BUILDER_CACHE"] ??= join(runs, "builder-cache");
process.env["electron_config_cache"] ??= join(runs, "electron-cache");

const src = (file: string) => join(here, "src", file);

async function bundle() {
  const results = await Promise.all([
    Bun.build({
      entrypoints: [src("main.ts")],
      outdir: stage,
      naming: "main.js",
      target: "node",
      format: "esm",
      external: ["electron"],
    }),
    Bun.build({
      entrypoints: [src("preload.ts")],
      outdir: stage,
      naming: "preload.cjs",
      target: "node",
      format: "cjs",
      external: ["electron"],
    }),
    Bun.build({
      entrypoints: [src("renderer.ts")],
      outdir: stage,
      naming: "renderer.js",
      target: "browser",
      format: "iife",
    }),
  ]);
  for (const result of results) {
    if (!result.success) throw new AggregateError(result.logs, "Bun.build failed");
  }
  cpSync(src("index.html"), join(stage, "index.html"));
  const manifest = {
    name: "applycalm-e2e-spike",
    version: "0.0.1",
    type: "module",
    main: "main.js",
  };
  writeFileSync(join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

// bun install can relink electron without its binary. Reading its path puts the binary back.
const electronBinary: unknown = createRequire(import.meta.url)("electron");
if (typeof electronBinary !== "string") throw new Error("electron gave no path to its binary");
// The version that bun install put here, so the build never names another one.
function installedElectronVersion(): string {
  const file = join(here, "node_modules", "electron", "package.json");
  const manifest: unknown = JSON.parse(readFileSync(file, "utf8"));
  const version: unknown =
    typeof manifest === "object" && manifest !== null
      ? Reflect.get(manifest, "version")
      : undefined;
  if (typeof version !== "string") throw new Error(`${file} names no version`);
  return version;
}
const electronVersion = installedElectronVersion();

await bundle();
await pack({
  projectDir: stage,
  targets: Platform.MAC.createTarget("dir"),
  config: {
    appId: "com.applycalm.spike.e2e",
    productName: "ApplyCalm E2E Spike",
    directories: { output },
    files: ["**/*"],
    electronVersion,
    electronDist: join(here, "node_modules", "electron", "dist"),
    npmRebuild: false,
    nodeGypRebuild: false,
    // As a shipped build: no ELECTRON_RUN_AS_NODE, no NODE_OPTIONS, no --inspect. Flipping a fuse
    // rewrites the binary, and nothing signs this build, so its ad hoc signature is reset.
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      resetAdHocDarwinSignature: true,
    },
    mac: {
      identity: null,
      // No Dock icon, for test builds only. main.ts also shows its window inactive.
      extendInfo: { LSUIElement: true },
    },
  },
});
console.log(`Packaged ApplyCalm E2E Spike with Electron ${electronVersion} into runs/dist.`);
