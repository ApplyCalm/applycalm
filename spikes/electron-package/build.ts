// Bundles the app's three parts with Bun, then packages them with electron-builder
// into an unpacked macOS app in runs/dist. Writes runs/build.json.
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

const timings: Record<string, number> = {};
async function timed(name: string, step: () => Promise<unknown>) {
  const start = performance.now();
  await step();
  timings[name] = Math.round(performance.now() - start);
}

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
    name: "applycalm-package-spike",
    version: "0.0.1",
    type: "module",
    main: "main.js",
  };
  writeFileSync(join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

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

// bun install can relink electron without its binary. Reading its path puts the binary back.
await timed("fetch the Electron binary", async () => createRequire(import.meta.url)("electron"));
await timed("bundle with Bun.build", bundle);
await timed("package with electron-builder", () =>
  pack({
    projectDir: stage,
    targets: Platform.MAC.createTarget("dir"),
    config: {
      appId: "com.applycalm.spike.package",
      productName: "ApplyCalm Package Spike",
      directories: { output },
      files: ["**/*"],
      electronVersion,
      // The Electron that bun install already put here, so nothing is downloaded again.
      electronDist: join(here, "node_modules", "electron", "dist"),
      npmRebuild: false,
      nodeGypRebuild: false,
      mac: {
        identity: null,
        // No Dock icon. The app can still become the active one, so main.ts shows its window inactive.
        extendInfo: { LSUIElement: true },
      },
    },
  }),
);

const report = { runtime: `bun ${Bun.version}`, electron: electronVersion, timings };
writeFileSync(join(runs, "build.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
