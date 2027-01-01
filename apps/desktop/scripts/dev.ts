// Runs the desktop app for development, as T3 Code's desktop dev mode does:
//   bun run desktop:dev
// Vite serves the page with hot reload. Bun bundles the main process and the preload script into
// apps/desktop/dist/dev, and Electron restarts when their code changes. The dev app keeps its data
// in a folder of its own, "ApplyCalm Dev", apart from a person's build.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, rmSync, watch, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { endOf, WATCHED } from "./dev-run.ts";
import { buildPdfPage } from "./pdf-page.ts";
import { bundlePreload } from "./preload-bundle.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(desktop, "dist", "dev");
const src = (path: string) => join(desktop, "src", path);
const PERSON_READ = join(desktop, "../../packages/harness-bridge/src/tools/person-read.ts");
const PRESS_READER = join(desktop, "../../packages/browser-engine/src/press-reader.ts");
const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const electronBinary = electron;

/** Writes them in a process of its own, which reads the list of fonts as it is by now. */
async function writeBeside(): Promise<boolean> {
  const script = join(desktop, "scripts", "beside-main.ts");
  const run = Bun.spawn([process.execPath, script, out], { stdout: "inherit", stderr: "inherit" });
  return (await run.exited) === 0;
}

async function bundleMain(): Promise<boolean> {
  rmSync(join(out, "chunks"), { recursive: true, force: true });
  const define = {
    APPLYCALM_TEST_BUILD: "false",
    APPLYCALM_DEV_BUILD: "true",
    APPLYCALM_ENCRYPTS_COOKIES: "false",
    APPLYCALM_SERVER: JSON.stringify(process.env["APPLYCALM_SERVER"] ?? ""),
    APPLYCALM_UPDATES: JSON.stringify("nobody"),
  };
  const results = await Promise.all([
    Bun.build({
      entrypoints: [src("main/main.ts")],
      outdir: out,
      naming: { entry: "main.js", chunk: "chunks/[name]-[hash].js" },
      target: "node",
      format: "esm",
      splitting: true,
      external: ["electron"],
      define,
    }),
    Bun.build({
      entrypoints: [join(desktop, "../../packages/harness-bridge/src/opencode/search-plugin.ts")],
      outdir: out,
      naming: "search-plugin.js",
      target: "node",
      format: "esm",
    }),
    Bun.build({
      entrypoints: [
        join(desktop, "../../packages/harness-bridge/src/pi/prompt.ts"),
        join(desktop, "../../packages/harness-bridge/src/pi/own-extension.ts"),
      ],
      outdir: out,
      naming: "[name].js",
      target: "node",
      format: "esm",
    }),
    // The worker that reads each question off the main thread (person-reader.ts), beside main.js.
    Bun.build({
      entrypoints: [PERSON_READ],
      outdir: out,
      naming: "person-read.js",
      target: "node",
      format: "esm",
    }),
    Bun.build({
      entrypoints: [src("main/document-read.ts")],
      outdir: out,
      naming: "document-read.js",
      target: "node",
      format: "esm",
    }),
    bundlePreload(src("preload/preload.ts"), out, "preload.cjs"),
    // The one script of the app that a site's page runs, in a world of its own.
    bundlePreload(PRESS_READER, out, "press-reader.cjs"),
    buildPdfPage(out),
  ]);
  for (const log of results.flatMap((result) => result.logs)) console.error(log);
  return (await writeBeside()) && results.every((result) => result.success);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const manifest = { name: "applycalm", productName: "ApplyCalm", type: "module", main: "main.js" };
writeFileSync(join(out, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

// Vite takes the next free port when its own is taken.
const page = await createServer({
  configFile: join(desktop, "vite.config.ts"),
  root: src("renderer"),
  server: { host: "127.0.0.1" },
});
await page.listen();
const pageAddress = page.resolvedUrls?.local[0];
if (pageAddress === undefined) throw new Error("Vite's dev server gave no address");

let app: ChildProcess | undefined;
let restarting = false;
let stopping = false;

function startApp(): void {
  // Electron started as Node would run no window.
  const { ELECTRON_RUN_AS_NODE: _asNode, ...inherited } = process.env;
  const env = { ...inherited, APPLYCALM_DEV_URL: pageAddress };
  const started = spawn(electronBinary, [join(out, "main.js")], { stdio: "inherit", env });
  started.on("exit", (code) => {
    if (app !== started) return;
    app = undefined;
    // The person closed the app, or it failed: the dev run ends as it did.
    if (!restarting) void stop(endOf(code));
  });
  app = started;
}

async function stop(code = 0): Promise<void> {
  // The app this ends says so too.
  if (stopping) return;
  stopping = true;
  app?.kill();
  await page.close();
  process.exit(code);
}

async function restart(): Promise<void> {
  restarting = true;
  const running = app;
  if (running !== undefined) {
    const exited = new Promise((done) => running.once("exit", done));
    running.kill();
    await exited;
  }
  if (await bundleMain()) startApp();
  else console.error("The main process did not build. Save a fix to try again.");
  restarting = false;
}

// One restart at a time: a change saved during a build restarts the app again after it, and no
// second Electron starts beside the first.
let pending: ReturnType<typeof setTimeout> | undefined;
// The first build goes through the same queue, so a save during it waits for the first app.
let rebuilding: Promise<void> = (async () => {
  if (!(await bundleMain())) throw new Error("The main process did not build");
  startApp();
})();
for (const folder of WATCHED) {
  watch(folder, { recursive: true }, () => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      // A failed build is shown, and the next saved fix tries again.
      rebuilding = rebuilding.then(restart).catch((error: unknown) => console.error(error));
    }, 150);
  });
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());

await rebuilding;
console.log(`ApplyCalm runs in dev mode. The page is served from ${pageAddress}`);
