// Builds the desktop app into an unpacked macOS app.
//   bun apps/desktop/scripts/build.ts          a build for a person, in apps/desktop/dist/pack
//   bun apps/desktop/scripts/build.ts --test   a build for the end-to-end tests, with no Dock icon
//                                              and a bundle ID of its own, in apps/desktop/dist/pack-test,
//                                              and the dev build's main process in apps/desktop/dist/dev-test
// Bun bundles the main process and the preload script, Vite builds the page, electron-builder packs.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build as pack, Platform } from "electron-builder";
import { build as buildPage } from "vite";
import { copyCvFonts } from "./cv-fonts.ts";
import { writePlaybooks } from "./playbooks.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const stage = join(desktop, "dist", "app");
const forTests = process.argv.includes("--test");
// A test build never replaces a person's build, which keeps its Dock icon.
const output = join(desktop, "dist", forTests ? "pack-test" : "pack");
// electron-builder and electron keep their downloads in ~/Library/Caches unless told otherwise.
process.env["ELECTRON_BUILDER_CACHE"] ??= join(desktop, "dist", "cache", "builder");
process.env["electron_config_cache"] ??= join(desktop, "dist", "cache", "electron");

function manifestOf(file: string): Record<string, unknown> {
  const manifest: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (typeof manifest !== "object" || manifest === null) throw new Error(`${file} is no object`);
  return Object.fromEntries(Object.entries(manifest));
}

function stringField(manifest: Record<string, unknown>, key: string): string {
  const value = manifest[key];
  if (typeof value !== "string") throw new Error(`The manifest names no ${key}`);
  return value;
}

const src = (file: string) => join(desktop, "src", file);

async function bundleMain(outdir: string, devBuild: boolean): Promise<void> {
  const results = await Promise.all([
    Bun.build({
      entrypoints: [src("main/main.ts")],
      outdir,
      naming: "main.js",
      target: "node",
      format: "esm",
      external: ["electron"],
      define: { APPLYCALM_TEST_BUILD: String(forTests), APPLYCALM_DEV_BUILD: String(devBuild) },
    }),
    // A sandboxed preload cannot import, so it is one CommonJS file.
    Bun.build({
      entrypoints: [src("preload/preload.ts")],
      outdir,
      naming: "preload.cjs",
      target: "node",
      format: "cjs",
      external: ["electron"],
    }),
  ]);
  for (const result of results) {
    if (!result.success) throw new AggregateError(result.logs, "Bun.build failed");
  }
  copyCvFonts(outdir);
  writePlaybooks(outdir);
}

rmSync(join(desktop, "dist", "app"), { recursive: true, force: true });
rmSync(output, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

// bun install can relink electron without its binary. Reading its path puts the binary back.
const electronBinary: unknown = createRequire(join(desktop, "package.json"))("electron");
if (typeof electronBinary !== "string") throw new Error("electron gave no path to its binary");
const electron = manifestOf(join(desktop, "node_modules", "electron", "package.json"));
const electronVersion = stringField(electron, "version");
const version = stringField(manifestOf(join(desktop, "package.json")), "version");

await bundleMain(stage, false);
await buildPage({
  configFile: join(desktop, "vite.config.ts"),
  root: join(desktop, "src", "renderer"),
  logLevel: "warn",
});
// The measured pass loads axe-core from the page's own address, which the page's policy allows.
// Only a test build carries it.
if (forTests) {
  const axe = join(desktop, "node_modules", "axe-core", "axe.min.js");
  copyFileSync(axe, join(stage, "renderer", "axe.min.js"));
}
const appManifest = {
  name: "applycalm",
  productName: "ApplyCalm",
  version,
  type: "module",
  main: "main.js",
};
writeFileSync(join(stage, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);
// A test build carries the main process `bun run desktop:dev` runs too, so a test can start it.
if (forTests) {
  const devTest = join(desktop, "dist", "dev-test");
  rmSync(devTest, { recursive: true, force: true });
  mkdirSync(devTest, { recursive: true });
  await bundleMain(devTest, true);
  writeFileSync(join(devTest, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);
}

await pack({
  projectDir: stage,
  targets: Platform.MAC.createTarget("dir"),
  config: {
    // The tests watch which app is in front by bundle ID, so a person's own copy must not share it.
    appId: forTests ? "com.applycalm.desktop.test" : "com.applycalm.desktop",
    productName: "ApplyCalm",
    directories: { output },
    files: ["**/*"],
    electronVersion,
    electronDist: join(desktop, "node_modules", "electron", "dist"),
    npmRebuild: false,
    nodeGypRebuild: false,
    // As a shipped build: no ELECTRON_RUN_AS_NODE, no NODE_OPTIONS, no --inspect.
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      resetAdHocDarwinSignature: true,
    },
    mac: {
      identity: null,
      // A test build has no Dock icon. A person's build keeps it (spikes/electron-package).
      ...(forTests ? { extendInfo: { LSUIElement: true } } : {}),
    },
  },
});
console.log(
  `Packed ApplyCalm ${version} with Electron ${electronVersion}${forTests ? " for tests" : ""}.`,
);
