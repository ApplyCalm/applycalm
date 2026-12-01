// Starts the packaged test build in the background and attaches Playwright over its DevTools
// port, as T3 Code's scripts/smoke-desktop-app.ts does (spikes/electron-e2e).
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { env } from "node:process";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import type { Settings } from "../../src/shared/settings.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BUNDLE_ID = "com.applycalm.desktop.test";
export const STEP_MS = 30_000;
// Bun's node:test gives each test and hook 5 s unless told otherwise.
export const LIMIT = { timeout: 120_000 };

export interface RunningApp {
  readonly page: Page;
  readonly close: () => Promise<void>;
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

async function stop(child: ChildProcess, browser: Browser | undefined): Promise<void> {
  await browser?.close();
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  const stopped = await Promise.race([
    exited.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 10_000).unref()),
  ]);
  if (!stopped) child.kill("SIGKILL");
}

function backgroundEnv(userData: string): NodeJS.ProcessEnv {
  // Only what the app needs: no ELECTRON_RUN_AS_NODE from a runner that is Electron itself.
  return {
    PATH: env["PATH"] ?? "",
    HOME: env["HOME"] ?? "",
    APPLYCALM_BACKGROUND: "1",
    APPLYCALM_USER_DATA: userData,
  };
}

/** Starts one more copy of the app on `userData`, and gives its exit code once it quits. */
export function runSecondCopy(userData: string): Promise<number | null> {
  const child = spawn(appExecutable(), [], { stdio: "ignore", env: backgroundEnv(userData) });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`The second copy was still running after ${STEP_MS} ms`));
    }, STEP_MS);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

/**
 * Starts the app on `userData`, and waits until its page has rendered the settings. With
 * `settings`, the app starts from them, whatever this Mac's own language and appearance.
 */
export async function startApp(userData: string, settings?: Settings): Promise<RunningApp> {
  if (settings !== undefined) {
    writeFileSync(join(userData, "settings.json"), `${JSON.stringify(settings)}\n`);
  }
  const child = spawn(appExecutable(), ["--remote-debugging-port=0"], {
    stdio: ["ignore", "ignore", "pipe"],
    env: backgroundEnv(userData),
  });
  let browser: Browser | undefined;
  try {
    browser = await chromium.connectOverCDP(await devToolsEndpoint(child), { timeout: STEP_MS });
    const context = browser.contexts()[0];
    if (context === undefined) throw new Error("The app exposed no browser context");
    const page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: STEP_MS }));
    // Playwright emulates a light scheme on the page it attaches to. Raw CDP read dark there, so
    // the test turns the emulation off and sees the scheme the app itself set.
    await page.emulateMedia({ colorScheme: null });
    await page.getByRole("radiogroup").first().waitFor({ timeout: STEP_MS });
    const opened = browser;
    return { page, close: () => stop(child, opened) };
  } catch (error) {
    await stop(child, browser);
    throw error;
  }
}
