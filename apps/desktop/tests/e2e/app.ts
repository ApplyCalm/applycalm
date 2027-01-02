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
  writeFileSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";
import { env } from "node:process";
import { after, afterEach, before } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { type Browser, type CDPSession, chromium, type Locator, type Page } from "playwright-core";
import { codeOfEnd, LIMIT_SIGNAL } from "../../src/main/limit-end.ts";
import { unpackedResources } from "../../scripts/unpacked.ts";
import type { Section } from "../../src/renderer/settings/sections.ts";
import { USUAL } from "../../src/main/window-place.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { startedSites } from "../forms/server.ts";
import { atTestEnd } from "./at-test-end.ts";
import { keepPictures } from "./kept-pictures.ts";
import { exitCode, isOver, windowOpened } from "./launched.ts";
import { looksAtFront } from "./front-windows.ts";
import { quitsWhenAsked } from "./quit-windows.ts";
import { runFolders } from "./run-folders.ts";
import { drawnWhole, openScreen, reviewPagesAt, shown, shownAt, shownWhen } from "./shown.ts";
import { type Cues, type StartOptions, switchesOf } from "./start-options.ts";
import { UNSEEN } from "./unseen.ts";
import { writeNew } from "./write-new.ts";

// Every wait of a test goes through `shown`, so the tests take it with the rest from here.
export { drawnWhole, openScreen, shown, shownAt, shownWhen };

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WINDOWS = process.platform === "win32";
export const DEBUG_PORT = "--remote-debugging-port=0";
// Each fresh profile discards its shaders. Writing them can delay exit under load.
const FRESH_PROFILE_ARGS = [DEBUG_PORT, "--disable-gpu-shader-disk-cache", ...UNSEEN];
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

/** A Windows PC with no screen, as over SSH, has room for a smaller window than the usual one. */
export async function giveRoom(page: Page): Promise<void> {
  if (WINDOWS && (await page.evaluate(() => innerWidth)) < USUAL.width)
    await setPageSize(page, USUAL);
}

const execFileAsync = promisify(execFile);
const folders = runFolders(join(desktop, "dist", "e2e"), process.pid);
process.once("exit", folders.finish);
export const freshFolder = folders.freshFolder;

export interface RunningApp {
  readonly page: Page;
  /** Asks the app to quit, as `askedToQuit` does, and fails unless it quit by itself with 0. */
  readonly close: () => Promise<void>;
  /** Waits until the app has quit by itself with 0, as after its window closed, or fails. */
  readonly quits: () => Promise<void>;
  /** Whether the limit of its quit ended the app, and not Chromium (quit-limit.ts). */
  readonly endedAtLimit: () => boolean;
}

export function appExecutable(): string {
  const pack = join(desktop, "dist", "pack-test");
  if (process.platform !== "darwin") {
    const name = WINDOWS ? "ApplyCalm.exe" : "applycalm";
    const program = join(pack, ...unpackedResources(process).slice(0, -1), name);
    if (!existsSync(program))
      throw new Error(`No ${name}. Run bun apps/desktop/scripts/build.ts --test`);
    return program;
  }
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

/** The same on Windows, where a program is known by its path: none of this checkout came up. */
function watchFrontOnWindows(): () => void {
  let ended: (() => readonly string[]) | undefined;
  before(async () => {
    ended = await looksAtFront();
  }, LIMIT);
  after(() => void ended?.(), LIMIT);
  return () => {
    const checkout = join(desktop, "..", "..", sep).toLowerCase();
    const own = ended?.().filter((path) => path.toLowerCase().startsWith(checkout));
    ended = undefined;
    assert.deepEqual(own, []);
  };
}

/**
 * Samples the app in front while one test file runs, without blocking Node's event loop, and gives
 * the check for the file's last test: the test app never came to the front (AGENTS.md rule 1).
 * Linux has no question for it that each desktop answers.
 */
export function watchFront(bundleId: string = BUNDLE_ID): () => void {
  if (WINDOWS) return watchFrontOnWindows();
  if (process.platform !== "darwin") return () => assert.notEqual(process.platform, "darwin");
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
    assert.equal(fronts.filter((id) => id === bundleId).length, 0);
  };
}

/** The page of the app's window. */
function windowPage(browser: Browser): Page {
  const page = browser.contexts()[0]?.pages()[0];
  if (page === undefined) throw new Error("The app's window has no page");
  return page;
}

/** Answers whether `child` has exited, waiting up to `ms` for it. */
function exitedWithin(child: ChildProcess, ms: number): Promise<boolean> {
  if (isOver(child)) return Promise.resolve(true);
  return Promise.race([
    new Promise<boolean>((resolve) => child.once("exit", () => resolve(true))),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms).unref()),
  ]);
}

/** How `child` ended: "quit" when it exited with 0 or by its own limit, or what it ended with. */
const endingOf = (child: ChildProcess): string =>
  codeOfEnd(child.exitCode, child.signalCode) === 0
    ? "quit"
    : `ended with ${String(child.signalCode ?? child.exitCode)}`;

// The most a quit may take on a Mac, and two seconds more: 13 s for the app's stops (quit.ts), 5 s for
// the save of the sites' data (sites-saved.ts) and 12 s until the limit ends the app (limit-end.ts).
const QUIT_MS = 32_000;

/** Asks the app to quit, and answers whether it ended within QUIT_MS. */
async function askedToQuit(
  child: ChildProcess,
  browser: Browser | undefined,
  userData: string,
): Promise<boolean> {
  if (WINDOWS && browser?.isConnected() === true)
    return quitsWhenAsked(browser, userData, () => isOver(child), QUIT_MS);
  await browser?.close();
  if (!isOver(child)) child.kill("SIGTERM");
  return exitedWithin(child, QUIT_MS);
}

/** Closes the app, and answers how it ended, as `endingOf` says, unless it had to be killed. */
async function closed(
  child: ChildProcess,
  browser: Browser | undefined,
  userData: string,
): Promise<string> {
  if (await askedToQuit(child, browser, userData)) return endingOf(child);
  child.kill("SIGKILL");
  return `was still running ${String(QUIT_MS)} ms after it was asked to quit, and was killed`;
}

/** Stops the app and answers how it ended, after a picture of it when the run keeps them. */
async function stop(
  child: ChildProcess,
  browser: Browser | undefined,
  userData: string,
): Promise<string> {
  let ending = "";
  try {
    // Asked for by the release check alone (release-check.ts), since each picture takes a moment.
    if (env["APPLYCALM_E2E_PICTURES"] === "1") await keepPictures(browser, userData);
  } finally {
    ending = await closed(child, browser, userData);
  }
  return ending;
}

/**
 * Starts an app that ends with the test at work, which fails when it passed and left the app open.
 * Nothing starts once that test is over.
 */
function startedInTest<Child extends ChildProcess>(
  start: () => Child,
  end: (child: Child) => Promise<unknown>,
): Child {
  let child: Child | undefined;
  atTestEnd(async () => {
    if (child === undefined || isOver(child)) return;
    await end(child);
    throw new Error("The test ended with its app still open");
  });
  child = start();
  return child;
}

/**
 * Fails unless the app quit by itself with 0. A quit that hangs fails a test, as it would fail a
 * person, and so does a crash after the last thing a test reads.
 */
function quitOrFail(ending: string): void {
  if (ending !== "quit") throw new Error(`The app ${ending}`);
}

const endedAtLimit = (child: ChildProcess) => () => child.signalCode === LIMIT_SIGNAL;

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

/**
 * The person's folders on Windows, inside the test's own. Node hands a program the real USERPROFILE
 * when it is left out, and the app asks Windows for the folder of Codex when CODEX_HOME is.
 */
function windowsFolders(userData: string): NodeJS.ProcessEnv {
  const home = join(providerRootOf(userData), "home");
  const [codex, temp] = [join(home, ".codex"), join(userData, "temp")];
  for (const folder of [codex, temp]) mkdirSync(folder, { recursive: true });
  return {
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, "AppData", "Roaming"),
    LOCALAPPDATA: join(providerRootOf(userData), "AppData", "Local"),
    CODEX_HOME: codex,
    TEMP: temp,
    TMP: temp,
  };
}

/**
 * The screen a Linux app opens its windows on, and how file names are written there, in which
 * Chromium reads an Arabic one. The other systems tell both without a variable.
 */
const linuxDesktop = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(["DISPLAY", "XAUTHORITY"].map((name) => [name, env[name]])),
  LANG: "C.UTF-8",
});

export function backgroundEnv(userData: string, cues: Cues): NodeJS.ProcessEnv {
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
    ...(WINDOWS ? windowsFolders(userData) : {}),
    ...(process.platform === "linux" ? linuxDesktop() : {}),
    ...cues,
  };
}

/** Starts a copy of the app on `userData` that is to quit by itself, and gives its exit code. */
export function exitCodeOf(userData: string, cues: Cues = {}, ...args: string[]) {
  const quiet = backgroundEnv(userData, cues);
  const child = spawn(appExecutable(), args, { stdio: "ignore", env: quiet });
  return exitCode(child, STEP_MS);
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

/**
 * Starts the app on `userData`, and waits until its page has rendered its first screen. With
 * `settings`, the app starts from them, whatever this Mac's own language and appearance.
 */
export async function startApp(
  userData: string,
  settings?: Settings,
  options: Cues & StartOptions = {},
  shaderCache: "default" | "off" = "off",
): Promise<RunningApp> {
  const { preserveTabScheme = false, siteHere, withoutGpu, main, words = [], ...cues } = options;
  if (settings !== undefined) {
    writeFileSync(join(userData, "settings.json"), `${JSON.stringify(settings)}\n`);
  }
  const args = shaderCache === "default" ? [DEBUG_PORT, ...UNSEEN] : FRESH_PROFILE_ARGS;
  const switches = [...switchesOf(siteHere, withoutGpu), ...words];
  const from = main === undefined ? [] : [main];
  let browser: Browser | undefined;
  const child = startedInTest(
    () =>
      spawn(main ? process.execPath : appExecutable(), [...from, ...args, ...switches], {
        stdio: ["ignore", "ignore", "pipe"],
        env: backgroundEnv(userData, cues),
      }),
    (app) => stop(app, browser, userData),
  );
  try {
    // Playwright can tell a new tab to use Light before its first script runs. Other tests
    // need Playwright's focus emulation and download events, which noDefaults also removes.
    browser = await chromium.connectOverCDP(await windowOpened(child, STEP_MS), {
      timeout: STEP_MS,
      noDefaults: preserveTabScheme,
    });
    const page = windowPage(browser);
    if (!preserveTabScheme) await page.emulateMedia({ colorScheme: null });
    await giveRoom(page);
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    const opened = browser;
    const close = async () => {
      const ending = await stop(child, opened, userData);
      // A test that cues a failure reads the log itself.
      if (cues.APPLYCALM_FAIL === undefined) assertNoErrorsLogged(userData);
      quitOrFail(ending);
    };
    return { page, close, quits: quitsBy(child), endedAtLimit: endedAtLimit(child) };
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
  let browser: Browser | undefined;
  const child = startedInTest(
    () =>
      spawn(process.execPath, [main, ...FRESH_PROFILE_ARGS], {
        stdio: ["ignore", "ignore", "pipe"],
        env: { ...backgroundEnv(userData, cues), APPLYCALM_DEV_URL: devUrl },
      }),
    (app) => stop(app, browser, userData),
  );
  try {
    browser = await chromium.connectOverCDP(await windowOpened(child, STEP_MS), {
      timeout: STEP_MS,
    });
    const page = windowPage(browser);
    const opened = browser;
    const close = async () => {
      const ending = await stop(child, opened, userData);
      // A dev build keeps its data in a folder of its own (main.ts). A test that cues a failure
      // reads the log itself.
      if (cues.APPLYCALM_FAIL === undefined) assertNoErrorsLogged(`${userData} Dev`);
      quitOrFail(ending);
    };
    return { page, close, quits: quitsBy(child), endedAtLimit: endedAtLimit(child) };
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

/** Presses `control` and opens Settings in the same task, so the work's end comes under it. */
export const pressUnderSettings = (control: Locator) =>
  control.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("The control is not an element");
    element.click();
    location.hash = "settings/general";
  });
