// Starts the packaged test build in the background and attaches Playwright over its DevTools
// port, as T3 Code's scripts/smoke-desktop-app.ts does (spikes/electron-e2e).
import assert from "node:assert/strict";
import { type ChildProcess, execFile, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";
import { env } from "node:process";
import { after, afterEach, before } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema } from "effect";
import { type Browser, type CDPSession, chromium, type Page } from "playwright-core";
import type { Section } from "../../src/renderer/settings/sections.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { startedSites } from "../forms/server.ts";
import { keepPictures } from "./kept-pictures.ts";
import { drawnWhole, openScreen, reviewPagesAt, shown, shownAt, shownWhen } from "./shown.ts";
import { writeNew } from "./write-new.ts";

// Every wait of a test goes through `shown`, so the tests take it with the rest from here.
export { drawnWhole, openScreen, shown, shownAt, shownWhen };

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEBUG_PORT = "--remote-debugging-port=0";
// Each fresh profile discards its shaders. Writing them can delay exit under load.
const FRESH_PROFILE_ARGS = [DEBUG_PORT, "--disable-gpu-shader-disk-cache"];
export const BUNDLE_ID = "com.applycalm.desktop.test";
export const STEP_MS = 30_000;
// Bun's node:test gives each test and hook 5 s unless told otherwise.
export const LIMIT = { timeout: 120_000 };

const sizers = new WeakMap<Page, CDPSession>();

/**
 * Lays the page out as a window of this size would, inside the page only. Playwright's own
 * setViewportSize resizes the window, and a test run never moves or shows its window.
 */
export async function setPageSize(
  page: Page,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  const session = sizers.get(page) ?? (await page.context().newCDPSession(page));
  sizers.set(page, session);
  await session.send("Emulation.setDeviceMetricsOverride", {
    width: size.width,
    height: size.height,
    deviceScaleFactor: 1,
    mobile: false,
  });
}

const execFileAsync = promisify(execFile);
const runRoot = join(desktop, "dist", "e2e", `run-${process.pid}`);
let createdRunRoot = false;
process.once("exit", (code) => {
  // Keep failure artifacts for inspection; clean passing runs with retries for lingering handles.
  if (code === 0 && createdRunRoot) {
    rmSync(runRoot, { recursive: true, force: true, maxRetries: 3 });
  }
});

/** An empty folder of its own under dist/e2e, for one test's app data or pictures. */
export function freshFolder(name: string): string {
  const folder = name === "shots" ? join(desktop, "dist", "e2e", name) : join(runRoot, name);
  if (name !== "shots") createdRunRoot = true;
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  return folder;
}

export interface RunningApp {
  readonly page: Page;
  /** Quits the app as the system does, with SIGTERM, and fails unless it quit by itself with 0. */
  readonly close: () => Promise<void>;
  /** Waits until the app has quit by itself with 0, as after its window closed, or fails. */
  readonly quits: () => Promise<void>;
}

function appExecutable(): string {
  const pack = join(desktop, "dist", "pack-test");
  const arch = existsSync(pack)
    ? readdirSync(pack).find((name) => existsSync(join(pack, name, "ApplyCalm.app")))
    : undefined;
  if (arch === undefined)
    throw new Error("No ApplyCalm.app. Run bun apps/desktop/scripts/build.ts --test");
  return join(pack, arch, "ApplyCalm.app", "Contents", "MacOS", "ApplyCalm");
}

/**
 * The bundle ID in lsappinfo's answer about one app. An app with no bundle ID answers [ NULL ],
 * and one that quit after the question which app is in front answers nothing. Neither is the test
 * app, which always has its bundle ID.
 */
export function bundleIdIn(info: string): string {
  return /bundleID="([^"]*)"/.exec(info)?.[1] ?? "";
}

/** The bundle ID of the app in front, from macOS's lsappinfo, or "" for an app with none. */
export function frontBundleId(): string {
  const front = spawnSync("lsappinfo", ["front"], { encoding: "utf8" });
  const asn = front.stdout.trim();
  if (front.status !== 0 || asn === "") throw new Error(`lsappinfo front failed: ${front.stderr}`);
  const info = spawnSync("lsappinfo", ["info", "-only", "bundleid", asn], { encoding: "utf8" });
  if (info.status !== 0) throw new Error(`lsappinfo info failed: ${info.stderr}`);
  return bundleIdIn(info.stdout);
}

/** Async front-app lookup that caches the bundle ID per ASN to avoid redundant lsappinfo calls. */
async function sampleFront(cache: { asn: string; id: string }): Promise<string> {
  const front = await execFileAsync("lsappinfo", ["front"], { encoding: "utf8" });
  const asn = front.stdout.trim();
  if (asn === "") throw new Error(`lsappinfo front returned empty ASN: ${front.stderr}`);
  if (asn === cache.asn) return cache.id;
  const info = await execFileAsync("lsappinfo", ["info", "-only", "bundleid", asn], {
    encoding: "utf8",
  });
  const id = bundleIdIn(info.stdout);
  cache.asn = asn;
  cache.id = id;
  return id;
}

/**
 * Samples the app in front while one test file runs, without blocking Node's event loop, and gives
 * the check for the file's last test: the test app never came to the front (AGENTS.md rule 1).
 */
export function watchFront(bundleId: string = BUNDLE_ID): () => void {
  const fronts: string[] = [];
  const errors: string[] = [];
  const cache = { asn: "", id: "" };
  let sampler: NodeJS.Timeout | undefined;
  let pending: Promise<void> | undefined;
  let stopped = false;
  const runTick = async () => {
    try {
      fronts.push(await sampleFront(cache));
    } catch (error) {
      if (!stopped) errors.push(String(error));
    } finally {
      pending = undefined;
    }
  };
  const tick = () => {
    if (pending !== undefined || stopped) return pending ?? Promise.resolve();
    pending = runTick();
    return pending;
  };
  before(async () => {
    await tick();
    sampler = setInterval(() => {
      void tick();
    }, 100);
  }, LIMIT);
  afterEach(async () => {
    await pending;
  }, LIMIT);
  after(() => {
    stopped = true;
    clearInterval(sampler);
  }, LIMIT);
  return () => {
    clearInterval(sampler);
    stopped = true;
    fronts.push(frontBundleId());
    assert.deepEqual(errors, []);
    assert.ok(fronts.length > 0, "the sampler took no samples");
    assert.equal(fronts.filter((id) => id === bundleId).length, 0);
  };
}

// Chromium prints the DevTools address on stderr once its port is open.
function devToolsEndpoint(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(
      () => reject(new Error(`No DevTools address in ${STEP_MS} ms`)),
      STEP_MS,
    );
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      reject(new Error(`The app exited (${code ?? signal}) before DevTools opened: ${output}`));
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const address = /DevTools listening on (ws:\/\/\S+)/.exec(output)?.[1];
      if (address === undefined) return;
      clearTimeout(timer);
      resolve(address);
    });
  });
}

const parseMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      method: Schema.optionalKey(Schema.String),
      params: Schema.optionalKey(
        Schema.Struct({
          targetInfo: Schema.optionalKey(
            Schema.Struct({ type: Schema.String, url: Schema.String }),
          ),
        }),
      ),
    }),
  ),
);

const PAGE_EVENTS: readonly (string | undefined)[] = [
  "Target.targetCreated",
  "Target.targetInfoChanged",
];

/**
 * Whether DevTools' `message` tells of a page that is loading an address. The window's page is
 * announced with none, and gets the app's address a moment later. Playwright attached in between,
 * under load, and then reported no page.
 */
export function pageLoading(message: string): boolean {
  const { method, params } = parseMessage(message);
  const target = params?.targetInfo;
  if (!PAGE_EVENTS.includes(method) || target?.type !== "page") return false;
  return target.url !== "" && target.url !== "about:blank";
}

/**
 * Resolves once DevTools tells of a page loading an address. Asked to, it announces the pages open
 * already too.
 */
function pageAnnounced(endpoint: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`The app opened no window in ${STEP_MS} ms`));
    }, STEP_MS);
    socket.addEventListener("open", () => {
      socket.send(
        JSON.stringify({ id: 1, method: "Target.setDiscoverTargets", params: { discover: true } }),
      );
    });
    socket.addEventListener("message", (event) => {
      if (!pageLoading(String(event.data))) return;
      clearTimeout(timer);
      socket.close();
      resolve();
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("The app's DevTools closed before its window opened"));
    });
  });
}

/**
 * The app's DevTools address, once its window has a page. Playwright never reports a page that
 * Electron opens after Playwright attached, so a test that attached first waited in vain.
 */
async function windowOpened(child: ChildProcess): Promise<string> {
  const endpoint = await devToolsEndpoint(child);
  await pageAnnounced(endpoint);
  return endpoint;
}

/** The page of the app's window. */
function windowPage(browser: Browser): Page {
  const page = browser.contexts()[0]?.pages()[0];
  if (page === undefined) throw new Error("The app's window has no page");
  return page;
}

/** Answers whether `child` has exited, waiting up to `ms` for it. */
function exitedWithin(child: ChildProcess, ms: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return Promise.race([
    new Promise<boolean>((resolve) => child.once("exit", () => resolve(true))),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms).unref()),
  ]);
}

/** How `child` ended: "quit" when it exited with 0, or what it ended with. */
const endingOf = (child: ChildProcess): string =>
  child.exitCode === 0 ? "quit" : `ended with ${String(child.signalCode ?? child.exitCode)}`;

/** Closes the app, and answers how it ended, as `endingOf` says, unless it was killed after 10 s. */
async function closed(child: ChildProcess, browser: Browser | undefined): Promise<string> {
  await browser?.close();
  if (child.exitCode !== null || child.signalCode !== null) return endingOf(child);
  child.kill("SIGTERM");
  if (await exitedWithin(child, 10_000)) return endingOf(child);
  child.kill("SIGKILL");
  return "was still running 10 s after SIGTERM, and was killed";
}

/** Stops the app and answers how it ended, after a picture of it when the run keeps them. */
async function stop(
  child: ChildProcess,
  browser: Browser | undefined,
  userData: string,
): Promise<string> {
  let ending = "";
  try {
    // Asked for in CI alone (.github/workflows/macos.yml), since each picture takes a moment.
    if (env["APPLYCALM_E2E_PICTURES"] === "1") await keepPictures(browser, userData);
  } finally {
    ending = await closed(child, browser);
  }
  return ending;
}

/**
 * Fails unless the app quit by itself with 0. A quit that hangs fails a test, as it would fail a
 * person, and so does a crash after the last thing a test reads.
 */
function quitOrFail(ending: string): void {
  if (ending !== "quit") throw new Error(`The app ${ending}`);
}

/** Waits up to STEP_MS for `child` to quit by itself, and fails unless it quit with 0. */
const quitsBy = (child: ChildProcess) => async () => {
  if (!(await exitedWithin(child, STEP_MS)))
    throw new Error(`The app was still running ${String(STEP_MS)} ms after it was to quit`);
  quitOrFail(endingOf(child));
};

/**
 * The calls the fake harness makes in the app on `userData` (ENGINEERING §2.2). Every app a test
 * starts runs the fake, so no test reaches the person's own Codex.
 */
export const fakeHarnessFile = (userData: string): string => join(userData, "fake-harness.json");

/** Where the fake harness writes each turn's task, one JSON line each, for a test to read. */
export const fakeTasksFile = (userData: string): string => join(userData, "fake-tasks.jsonl");

/** Where the fake harness writes what each of its calls was answered, one JSON line each. */
export const fakeRepliesFile = (userData: string): string => join(userData, "fake-replies.jsonl");

/**
 * The folder that stands in for the PATH, the home folder and the application folders when the
 * app on `userData` looks for providers' tools, so no test runs the person's own Codex or Claude.
 * A test plants made-up tools under its bin, home and Applications folders.
 */
export const providerRootOf = (userData: string): string => join(userData, "providers");

/** Where the test build fails on cue (test-run.ts). */
export interface Cues {
  /** Use a scripted CLI from the test's provider root for a complete turn. */
  readonly APPLYCALM_FAKE_HARNESS?: "";
  readonly HOME?: string;
  readonly OPENAI_API_KEY?: "synthetic";
  readonly MISTRAL_API_KEY?: "synthetic";
  readonly APPLYCALM_FAIL?: "start" | "moves";
  readonly CODEX_HOME?: string;
  /** How long a provider's sign-in may take, in milliseconds. */
  readonly APPLYCALM_SIGN_IN_MS?: string;
}

function backgroundEnv(userData: string, cues: Cues): NodeJS.ProcessEnv {
  // A fake that makes no call, unless the test gave it calls of its own.
  if (!existsSync(fakeHarnessFile(userData))) writeFileSync(fakeHarnessFile(userData), "[]\n");
  // Only what the app needs: no ELECTRON_RUN_AS_NODE from a runner that is Electron itself.
  return {
    PATH: env["PATH"] ?? "",
    HOME: env["HOME"] ?? "",
    APPLYCALM_BACKGROUND: "1",
    APPLYCALM_USER_DATA: userData,
    APPLYCALM_FAKE_HARNESS: fakeHarnessFile(userData),
    APPLYCALM_FAKE_TASKS: fakeTasksFile(userData),
    APPLYCALM_FAKE_REPLIES: fakeRepliesFile(userData),
    APPLYCALM_PROVIDER_ROOT: providerRootOf(userData),
    APPLYCALM_LOCAL_SITES: startedSites.join(" "),
    ...cues,
  };
}

/** Starts a copy of the app on `userData` that is to quit by itself, and gives its exit code. */
export function exitCodeOf(userData: string, cues: Cues = {}): Promise<number | null> {
  const child = spawn(appExecutable(), [], { stdio: "ignore", env: backgroundEnv(userData, cues) });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`The copy was still running after ${STEP_MS} ms`));
    }, STEP_MS);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

/**
 * Throws with the log of the app on `userData` when its main process logged an error nothing
 * caught. The app goes on after one (ARCHITECTURE §9), so its page alone may not show it.
 */
export function assertNoErrorsLogged(userData: string): void {
  const log = join(userData, "logs", "errors.log");
  if (existsSync(log))
    throw new Error(
      `The main process logged an error nothing caught:\n${readFileSync(log, "utf8")}`,
    );
}

export function assertNoShaderData(userData: string): void {
  // Chromium creates empty databases. Count any bytes in a shader cache, including its index.
  const caches = new Set([
    "GraphiteDawnCache",
    "GPUCache",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "GrShaderCache",
    "ShaderCache",
    "GPUPersistentCache",
  ]);
  const files = readdirSync(userData, { recursive: true, encoding: "utf8" });
  const shaders = files.filter((path) => {
    if (!path.split(sep).some((name) => caches.has(name))) return false;
    const file = lstatSync(join(userData, path));
    return file.isFile() && file.size > 0;
  });
  assert.deepEqual(shaders, []);
}

/** Starts one more copy of the app on `userData`, and gives its exit code once it quits. */
export const runSecondCopy = (userData: string): Promise<number | null> => exitCodeOf(userData);

const resolverRules = (site: string): string =>
  `--host-resolver-rules=MAP ${site} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`;

/**
 * Starts the app on `userData`, and waits until its page has rendered its first screen. With
 * `settings`, the app starts from them, whatever this Mac's own language and appearance. The
 * site named `siteHere` is this computer, and no other site is found then.
 */
export async function startApp(
  userData: string,
  settings?: Settings,
  options: Cues & { readonly preserveTabScheme?: boolean; readonly siteHere?: string } = {},
  shaderCache: "default" | "off" = "off",
): Promise<RunningApp> {
  const { preserveTabScheme = false, siteHere, ...cues } = options;
  if (settings !== undefined) {
    writeFileSync(join(userData, "settings.json"), `${JSON.stringify(settings)}\n`);
  }
  const args = shaderCache === "default" ? [DEBUG_PORT] : FRESH_PROFILE_ARGS;
  const sites = siteHere === undefined ? [] : [resolverRules(siteHere)];
  const child = spawn(appExecutable(), [...args, ...sites], {
    stdio: ["ignore", "ignore", "pipe"],
    env: backgroundEnv(userData, cues),
  });
  let browser: Browser | undefined;
  try {
    // Playwright can tell a new tab to use Light before its first script runs. Other tests
    // need Playwright's focus emulation and download events, which noDefaults also removes.
    browser = await chromium.connectOverCDP(await windowOpened(child), {
      timeout: STEP_MS,
      noDefaults: preserveTabScheme,
    });
    const page = windowPage(browser);
    if (!preserveTabScheme) await page.emulateMedia({ colorScheme: null });
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    const opened = browser;
    const close = async () => {
      const ending = await stop(child, opened, userData);
      // A test that cues a failure reads the log itself.
      if (cues.APPLYCALM_FAIL === undefined) assertNoErrorsLogged(userData);
      quitOrFail(ending);
    };
    return { page, close, quits: quitsBy(child) };
  } catch (error) {
    await stop(child, browser, userData);
    throw error;
  }
}

/**
 * Starts the dev build that `bun run desktop:dev` runs, hidden, on `userData`, with its page
 * from `devUrl`, and gives the first page its window opens. The test runner is Electron itself.
 */
export async function startDevApp(
  userData: string,
  devUrl: string,
  cues: Cues = {},
): Promise<RunningApp> {
  const main = join(desktop, "dist", "dev-test", "main.js");
  if (!existsSync(main))
    throw new Error("No dev build. Run bun apps/desktop/scripts/build.ts --test");
  reviewPagesAt(new URL("/", devUrl).href);
  // A dev build keeps its data in a folder of its own, which would open on the set-up when new.
  const saved = join(`${userData} Dev`, "settings.json");
  mkdirSync(dirname(saved), { recursive: true });
  writeNew(saved, `${JSON.stringify({ language: "en", appearance: "light" })}\n`);
  const child = spawn(process.execPath, [main, ...FRESH_PROFILE_ARGS], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...backgroundEnv(userData, cues), APPLYCALM_DEV_URL: devUrl },
  });
  let browser: Browser | undefined;
  try {
    browser = await chromium.connectOverCDP(await windowOpened(child), { timeout: STEP_MS });
    const page = windowPage(browser);
    const opened = browser;
    const close = async () => {
      const ending = await stop(child, opened, userData);
      // A dev build keeps its data in a folder of its own (main.ts). A test that cues a failure
      // reads the log itself.
      if (cues.APPLYCALM_FAIL === undefined) assertNoErrorsLogged(`${userData} Dev`);
      quitOrFail(ending);
    };
    return { page, close, quits: quitsBy(child) };
  } catch (error) {
    await stop(child, browser, userData);
    throw error;
  }
}

/** Opens a section of the Settings window, which a person reaches from the frame's navigation. */
export async function openSettings(page: Page, section: Section): Promise<void> {
  await page.goto(`applycalm://app/index.html#settings/${section}`);
  await shown(page.locator(`[data-section=${section}]`), { timeout: STEP_MS });
}
