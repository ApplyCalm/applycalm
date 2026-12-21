// Builds the desktop app for macOS or as a private Windows x64 zip.
//   bun apps/desktop/scripts/build.ts          a build for a person, in apps/desktop/dist/pack
//   bun run desktop:build --win-x64            an unsigned zip in apps/desktop/dist/pack-win-x64
//   bun apps/desktop/scripts/build.ts --test   a build for the end-to-end tests, with no Dock icon
//                                              and a bundle ID of its own, in apps/desktop/dist/pack-test,
//                                              and the dev build's main process in apps/desktop/dist/dev-test
// Bun bundles the main process and the preload script, Vite builds the page, electron-builder packs.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build as pack } from "electron-builder";
import { build as buildPage } from "vite";
import {
  canReuseTestApp,
  collectWorkspaceDeps,
  inputsHash,
  inputsUnchanged,
  readCachedDeps,
  rendererBaseInputs,
  reuseCachedDir,
  stampOf,
  syncTestApp,
} from "./build-cache.ts";
import { buildTarget, windowsElectron } from "./build-target.ts";
import { copyCvFonts } from "./cv-fonts.ts";
import { writePlaybooks } from "./playbooks.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = buildTarget(process.argv.slice(2));
const { forTests, windows } = target;
const stage = join(desktop, "dist", windows ? "app-win-x64" : "app");
const clean = process.argv.includes("--clean");
// A test build never replaces a person's build, which keeps its Dock icon.
const output = join(desktop, "dist", target.output);
// electron-builder and electron keep their downloads in ~/Library/Caches unless told otherwise.
process.env["ELECTRON_BUILDER_CACHE"] ??= join(desktop, "dist", "cache", "builder");
process.env["electron_config_cache"] ||= join(desktop, "dist", "cache", "electron");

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
const PERSON_READ = join(desktop, "../../packages/harness-bridge/src/tools/person-read.ts");

async function bundleMain(outdir: string, devBuild: boolean): Promise<void> {
  const results = await Promise.all([
    Bun.build({
      entrypoints: [src("main/main.ts")],
      outdir,
      naming: { entry: "main.js", chunk: "chunks/[name]-[hash].js" },
      target: "node",
      format: "esm",
      splitting: true,
      minify: true,
      external: ["electron"],
      define: { APPLYCALM_TEST_BUILD: String(forTests), APPLYCALM_DEV_BUILD: String(devBuild) },
    }),
    Bun.build({
      entrypoints: [join(desktop, "../../packages/harness-bridge/src/opencode/search-plugin.ts")],
      outdir,
      naming: "search-plugin.js",
      target: "node",
      format: "esm",
    }),
    Bun.build({
      entrypoints: [join(desktop, "../../packages/harness-bridge/src/pi/prompt.ts")],
      outdir,
      naming: "prompt.js",
      target: "node",
      format: "esm",
    }),
    // The worker that reads each question off the main thread (person-reader.ts), beside main.js.
    Bun.build({
      entrypoints: [PERSON_READ],
      outdir,
      naming: "person-read.js",
      target: "node",
      format: "esm",
    }),
    Bun.build({
      entrypoints: [src("main/document-read.ts")],
      outdir,
      naming: "document-read.js",
      target: "node",
      format: "esm",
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

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

// bun install can relink electron without its binary. Reading its path puts the binary back.
const desktopRequire = createRequire(join(desktop, "package.json"));
if (!windows) {
  const electronBinary: unknown = desktopRequire("electron");
  if (typeof electronBinary !== "string") throw new Error("electron gave no path to its binary");
}
const electronDir = join(desktop, "node_modules", "electron");
const electron = manifestOf(join(electronDir, "package.json"));
const electronVersion = stringField(electron, "version");
const distribution = windows
  ? await windowsElectron(
      process.env["electron_config_cache"],
      electronVersion,
      stringField(
        manifestOf(join(electronDir, "checksums.json")),
        `electron-v${electronVersion}-win32-x64.zip`,
      ),
    )
  : { electronDist: join(electronDir, "dist") };
const builderVersion = stringField(
  manifestOf(desktopRequire.resolve("electron-builder/package.json")),
  "version",
);
const version = stringField(manifestOf(join(desktop, "package.json")), "version");

const appManifest = {
  name: "applycalm",
  productName: "ApplyCalm",
  version,
  type: "module",
  main: "main.js",
};
const devTest = join(desktop, "dist", "dev-test");
if (forTests) {
  rmSync(devTest, { recursive: true, force: true });
  mkdirSync(devTest, { recursive: true });
}

async function buildRenderer(stageRenderer: string): Promise<void> {
  const repo = join(desktop, "..", "..");
  const baseInputs = rendererBaseInputs(desktop, repo);
  const cacheRoot = join(desktop, "dist", "cache", "renderer");
  const cacheFiles = join(cacheRoot, "files");
  const stampFile = join(cacheRoot, ".renderer-stamp");
  const depsFile = join(cacheRoot, ".renderer-deps.json");
  if (forTests && !clean && !windows) {
    const cachedDeps = readCachedDeps(depsFile);
    if (cachedDeps !== undefined) {
      const expected = inputsHash([...baseInputs, ...cachedDeps]);
      if (reuseCachedDir(stampFile, expected, cacheFiles, stageRenderer)) return;
    }
  }
  const preBase = forTests && !windows ? inputsHash(baseInputs) : "";
  const buildStartedMs = Date.now();
  const built = await buildPage({
    configFile: join(desktop, "vite.config.ts"),
    root: join(desktop, "src", "renderer"),
    build: { outDir: stageRenderer },
    logLevel: "warn",
  });
  if (forTests && !windows) {
    mkdirSync(cacheRoot, { recursive: true });
    rmSync(stampFile, { force: true });
    const deps = collectWorkspaceDeps(built, repo);
    if (inputsUnchanged(preBase, baseInputs, deps, buildStartedMs)) {
      writeFileSync(depsFile, JSON.stringify(deps));
      const nextStamp = inputsHash([...baseInputs, ...deps]);
      syncTestApp(stageRenderer, cacheFiles, stampFile, nextStamp);
    }
  }
}

await Promise.all([
  bundleMain(stage, false),
  buildRenderer(join(stage, "renderer")),
  ...(forTests ? [bundleMain(devTest, true)] : []),
]);
// The measured pass loads axe-core from the page's own address, which the page's policy allows.
// Only a test build carries it.
if (forTests) {
  const axe = join(desktop, "node_modules", "axe-core", "axe.min.js");
  copyFileSync(axe, join(stage, "renderer", "axe.min.js"));
  writeFileSync(join(devTest, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);
}
writeFileSync(join(stage, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);

const packConfig = {
  // The tests watch which app is in front by bundle ID, so a person's own copy must not share it.
  appId: forTests ? "com.applycalm.desktop.test" : "com.applycalm.desktop",
  productName: "ApplyCalm",
  // Test builds unpack resources/app so unchanged Electron binaries can be updated in place.
  asar: !forTests,
  directories: { output },
  files: ["**/*"],
  electronVersion,
  ...distribution,
  ...(target.win ? { win: target.win } : {}),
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
};

const macDir = process.arch === "arm64" ? "mac-arm64" : "mac";
const resourcesApp = join(output, macDir, "ApplyCalm.app", "Contents", "Resources", "app");
const stampFile = join(output, ".electron-stamp");
const stamp = stampOf({ packConfig, version, arch: process.arch, builderVersion });

if (forTests && !clean && canReuseTestApp(stampFile, stamp, resourcesApp)) {
  syncTestApp(stage, resourcesApp, stampFile, stamp);
  console.log(`Updated ApplyCalm ${version} test bundle in place (Electron ${electronVersion}).`);
} else {
  rmSync(output, { recursive: true, force: true });
  await pack({
    projectDir: stage,
    targets: target.targets,
    publish: "never",
    config: packConfig,
  });
  if (forTests) writeFileSync(stampFile, `${stamp}\n`);
  console.log(
    `Packed ApplyCalm ${version} with Electron ${electronVersion}${forTests ? " for tests" : ""}.`,
  );
}
