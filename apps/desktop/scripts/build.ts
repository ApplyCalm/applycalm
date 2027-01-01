// Builds the desktop app, or the installers of one system.
//   bun apps/desktop/scripts/build.ts          a build for a person, in apps/desktop/dist/pack
//   bun run desktop:build --mac                a dmg and a zip for each processor, in apps/desktop/dist/pack-mac
//   bun run desktop:build --win                the Windows installer, in apps/desktop/dist/pack-win
//   bun run desktop:build --linux              an AppImage and a deb, in apps/desktop/dist/pack-linux
//   bun apps/desktop/scripts/build.ts --test   a build for the end-to-end tests, with no Dock icon
//                                              and a bundle ID of its own, in apps/desktop/dist/pack-test,
//                                              and the dev build's main process in apps/desktop/dist/dev-test
// Bun bundles the main process and the preload script, Vite builds the page, electron-builder packs.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { addressOf } from "@applycalm/server-contract/address";
import { build as pack } from "electron-builder";
import { build as buildPage } from "vite";
import { writeBesideMain } from "./beside-main.ts";
import {
  canReuseTestApp,
  collectWorkspaceDeps,
  inputsHash,
  readCachedDeps,
  rendererBaseInputs,
  rendererSources,
  rendererStamp,
  reuseCachedDir,
  stampOf,
  stateOf,
  syncTestApp,
} from "./build-cache.ts";
import { buildTarget, pinnedElectron } from "./build-target.ts";
import { checkMacApp, macApps } from "./mac-app.ts";
import { writeNotices } from "./notices.ts";
import { writeCommand } from "./command-line.ts";
import { ABOUT, encryptsCookies, packConfig, updatesOf } from "./pack-config.ts";
import { buildPdfPage } from "./pdf-page.ts";
import { bundlePreload } from "./preload-bundle.ts";
import { signingOf, withKeyFile } from "./signing.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = buildTarget(process.argv.slice(2));
const { forTests, installer } = target;
// Read first, so half a set of secrets stops the build before its long work.
const signing = signingOf(installer, process.env);
// ApplyCalm's own server, which the official builds alone are given (docs/DEVELOPERS.md).
const server = addressOf(process.env["APPLYCALM_SERVER"]) ?? "";
const stage = join(desktop, "dist", target.stage);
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

function checksums(): Record<string, string> {
  const listed = manifestOf(join(electronDir, "checksums.json"));
  return Object.fromEntries(Object.keys(listed).map((name) => [name, stringField(listed, name)]));
}

const src = (file: string) => join(desktop, "src", file);
const PERSON_READ = join(desktop, "../../packages/harness-bridge/src/tools/person-read.ts");
const PRESS_READER = join(desktop, "../../packages/browser-engine/src/press-reader.ts");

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
      define: {
        APPLYCALM_TEST_BUILD: String(forTests),
        APPLYCALM_DEV_BUILD: String(devBuild),
        APPLYCALM_ENCRYPTS_COOKIES: String(encryptsCookies(target, signing)),
        APPLYCALM_SERVER: JSON.stringify(server),
        APPLYCALM_UPDATES: JSON.stringify(devBuild ? "nobody" : updatesOf(target, signing)),
      },
    }),
    Bun.build({
      entrypoints: [join(desktop, "../../packages/harness-bridge/src/opencode/search-plugin.ts")],
      outdir,
      naming: "search-plugin.js",
      target: "node",
      format: "esm",
    }),
    Bun.build({
      entrypoints: [
        join(desktop, "../../packages/harness-bridge/src/pi/prompt.ts"),
        join(desktop, "../../packages/harness-bridge/src/pi/own-extension.ts"),
      ],
      outdir,
      naming: "[name].js",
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
    bundlePreload(src("preload/preload.ts"), outdir, "preload.cjs"),
    // The one script of the app that a site's page runs, in a world of its own.
    bundlePreload(PRESS_READER, outdir, "press-reader.cjs"),
  ]);
  for (const result of results) {
    if (!result.success) throw new AggregateError(result.logs, "Bun.build failed");
  }
  writeBesideMain(outdir);
}

const [legal, command] = [`${stage}-legal`, `${stage}-command`];
for (const folder of [stage, legal, command]) rmSync(folder, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
writeNotices(legal);
writeCommand(command, target);

// bun install can relink electron without its binary. Reading its path puts the binary back.
const desktopRequire = createRequire(join(desktop, "package.json"));
if (installer === undefined) {
  const electronBinary: unknown = desktopRequire("electron");
  if (typeof electronBinary !== "string") throw new Error("electron gave no path to its binary");
}
const electronDir = join(desktop, "node_modules", "electron");
const electron = manifestOf(join(electronDir, "package.json"));
const electronVersion = stringField(electron, "version");
// An installer's Electron is for another processor or system than this one, so it is downloaded.
const distribution =
  installer === undefined
    ? { electronDist: join(electronDir, "dist") }
    : await pinnedElectron(process.env["electron_config_cache"], electronVersion, checksums());
const builderVersion = stringField(
  manifestOf(desktopRequire.resolve("electron-builder/package.json")),
  "version",
);
const version = stringField(manifestOf(join(desktop, "package.json")), "version");

const appManifest = {
  name: "applycalm",
  productName: "ApplyCalm",
  version,
  author: ABOUT.author,
  license: ABOUT.license,
  description: ABOUT.description,
  homepage: ABOUT.homepage,
  // The name Linux desktops match the window to its launcher by.
  desktopName: "applycalm.desktop",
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
  if (forTests && !clean) {
    const cachedDeps = readCachedDeps(depsFile);
    if (cachedDeps !== undefined) {
      const expected = inputsHash([...baseInputs, ...cachedDeps]);
      if (reuseCachedDir(stampFile, expected, cacheFiles, stageRenderer)) return;
    }
  }
  const sources = rendererSources(desktop, repo);
  const began = { sources, before: forTests ? stateOf(sources) : "" };
  const built = await buildPage({
    configFile: join(desktop, "vite.config.ts"),
    root: join(desktop, "src", "renderer"),
    build: { outDir: stageRenderer },
    logLevel: "warn",
  });
  if (forTests) {
    mkdirSync(cacheRoot, { recursive: true });
    rmSync(stampFile, { force: true });
    const deps = collectWorkspaceDeps(built, repo);
    const nextStamp = rendererStamp(began, baseInputs, deps);
    if (nextStamp !== undefined) {
      writeFileSync(depsFile, JSON.stringify(deps));
      syncTestApp(stageRenderer, cacheFiles, stampFile, nextStamp);
    }
  }
}

await Promise.all([
  bundleMain(stage, false),
  buildPdfPage(stage),
  buildRenderer(join(stage, "renderer")),
  ...(forTests ? [bundleMain(devTest, true), buildPdfPage(devTest)] : []),
]);
// The measured pass loads axe-core from the page's own address, which the page's policy allows.
// Only a test build carries it.
if (forTests) {
  const axe = join(desktop, "node_modules", "axe-core", "axe.min.js");
  copyFileSync(axe, join(stage, "renderer", "axe.min.js"));
  writeFileSync(join(devTest, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);
}
writeFileSync(join(stage, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);

const config = packConfig(target, {
  output,
  electronVersion,
  distribution,
  signing,
  legal,
  command,
});

const macDir = process.arch === "arm64" ? "mac-arm64" : "mac";
const resourcesApp = join(output, macDir, "ApplyCalm.app", "Contents", "Resources", "app");
const stampFile = join(output, ".electron-stamp");
const packed = { packConfig: config, version, arch: process.arch, builderVersion };
const stamp = stampOf(packed, [legal, command]);

if (forTests && !clean && canReuseTestApp(stampFile, stamp, resourcesApp)) {
  syncTestApp(stage, resourcesApp, stampFile, stamp);
  console.log(`Updated ApplyCalm ${version} test bundle in place (Electron ${electronVersion}).`);
} else {
  rmSync(output, { recursive: true, force: true });
  await withKeyFile(process.env, () =>
    pack({ projectDir: stage, targets: target.targets, publish: "never", config }),
  );
  if (forTests) writeFileSync(stampFile, `${stamp}\n`);
  console.log(
    `Packed ApplyCalm ${version} with Electron ${electronVersion}${forTests ? " for tests" : ""}.`,
  );
}
if (installer === undefined || installer === "mac")
  for (const app of macApps(output)) checkMacApp(app, { signed: signing.signed, forTests });
