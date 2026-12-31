// Both tests share one window, so focus sampling has to cover the second test too.
// The packaged app disables the Node inspector. As in T3 Code's scripts/smoke-desktop-app.ts,
// Playwright attaches through Chromium's DevTools port.
import assert from "node:assert/strict";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { env } from "node:process";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { devToolsEndpoint, finishRun } from "./launch.ts";

const here = dirname(fileURLToPath(import.meta.url));
const PRODUCT = "ApplyCalm E2E Spike";
const STEP_MS = 30_000;
// Bun's node:test gives each test and hook 5 s unless told otherwise; node:test gives no limit.
const LIMIT = { timeout: 120_000 };
// The Electron version bun install put here, which the app names in its answer.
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

function appExecutable(): string {
  const dist = join(here, "runs", "dist");
  const arch = existsSync(dist)
    ? readdirSync(dist).find((name) => existsSync(join(dist, name, `${PRODUCT}.app`)))
    : undefined;
  if (arch === undefined) throw new Error(`No ${PRODUCT}.app under runs/dist. Run bun build.ts.`);
  return join(dist, arch, `${PRODUCT}.app`, "Contents", "MacOS", PRODUCT);
}

// The bundle ID of the app in front, from macOS's lsappinfo. Any failure fails the test.
function frontBundleId(): string {
  const front = spawnSync("lsappinfo", ["front"], { encoding: "utf8" });
  const asn = front.stdout.trim();
  if (front.status !== 0 || asn === "") throw new Error(`lsappinfo front failed: ${front.stderr}`);
  const info = spawnSync("lsappinfo", ["info", "-only", "bundleid", asn], { encoding: "utf8" });
  const id = /bundleID="([^"]*)"/.exec(info.stdout)?.[1];
  if (info.status !== 0 || id === undefined)
    throw new Error(`lsappinfo info failed: ${info.stdout}`);
  return id;
}

let child: ChildProcess | undefined;
let browser: Browser | undefined;
let page: Page;
const fronts: string[] = [];
const samplerErrors: string[] = [];
let sampler: NodeJS.Timeout | undefined;

function sampleFocus() {
  try {
    fronts.push(frontBundleId());
  } catch (error) {
    samplerErrors.push(String(error));
  }
}

before(async () => {
  const outDir = join(here, "runs", "launch");
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  sampler = setInterval(sampleFocus, 100);
  // Only what the app needs: no ELECTRON_RUN_AS_NODE from a runner that is Electron itself.
  // HOME stays real, as in T3 Code's test: macOS keeps the keychain there.
  child = spawn(appExecutable(), ["--remote-debugging-port=0"], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { PATH: env["PATH"] ?? "", HOME: env["HOME"] ?? "", APPLYCALM_SPIKE_OUT: outDir },
  });
  browser = await chromium.connectOverCDP(await devToolsEndpoint(child, STEP_MS), {
    timeout: STEP_MS,
  });
  const context = browser.contexts()[0];
  if (context === undefined) throw new Error("The app exposed no browser context over DevTools");
  page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: STEP_MS }));
  // The form shows before renderer.js runs, and Enter would then reload the page. The URL check
  // skips the first about:blank document.
  await page.waitForURL((url) => url.pathname.endsWith("/index.html"), {
    waitUntil: "load",
    timeout: STEP_MS,
  });
}, LIMIT);

after(async () => {
  clearInterval(sampler);
  if (child?.pid === undefined) return;
  sampleFocus();
  await finishRun({ fronts, samplerErrors, child, browser });
}, LIMIT);

async function replyFor(text: string): Promise<string | null> {
  const reply = page.getByRole("status");
  await reply.filter({ hasText: `${text}, from Electron` }).waitFor({ timeout: STEP_MS });
  return reply.textContent();
}

void test("the packaged app echoes what a person types", LIMIT, async () => {
  const field = page.getByLabel("Text");
  await field.pressSequentially("typed");
  await field.press("Enter");
  assert.equal(await replyFor("typed"), `typed, from Electron ${electronVersion}`);

  await field.fill("clicked");
  await page.getByRole("button", { name: "Send" }).click();
  assert.equal(await replyFor("clicked"), `clicked, from Electron ${electronVersion}`);
});

void test("the page shows the main process's refusal of a long text", LIMIT, async () => {
  const field = page.getByLabel("Text");
  await field.fill("x".repeat(101));
  await field.press("Enter");
  const reply = page.getByRole("status").filter({ hasText: "echo takes a short string" });
  await reply.waitFor({ timeout: STEP_MS });
});
