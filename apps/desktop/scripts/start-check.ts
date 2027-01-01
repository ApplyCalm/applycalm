// Starts one packed app, waits until its first window has drawn a screen, and closes that window.
import { type ChildProcess, spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { Schema } from "effect";
import { chromium } from "playwright-core";
import { codeOfEnd } from "../src/main/limit-end.ts";

// A Mac with Apple silicon translates the whole Intel app the first time it starts, which took
// longer than a minute on a busy one.
const STEP_MS = 180_000;

/**
 * Resolves with the DevTools address Chromium prints once the app listens on its port. A read can
 * end within the address, so its line has to be whole.
 */
export function devTools(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let printed = "";
    const timer = globalThis.setTimeout(
      () => reject(new Error(`The app opened no DevTools port in ${STEP_MS} ms: ${printed}`)),
      STEP_MS,
    );
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      reject(new Error(`The app ended (${String(code ?? signal)}) as it started: ${printed}`));
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      printed += chunk.toString();
      const address = /DevTools listening on (ws:\/\/\S+)\s/.exec(printed)?.[1];
      if (address === undefined) return;
      clearTimeout(timer);
      resolve(address);
    });
  });
}

/**
 * Resolves with the exit code of `child` once it has ended by itself, or if it already has. It is 0
 * for a quit that the app's own limit ended.
 */
export function ended(child: ChildProcess): Promise<number | null> {
  if (child.exitCode !== null || child.signalCode !== null)
    return Promise.resolve(codeOfEnd(child.exitCode, child.signalCode));
  return new Promise((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error(`The app still ran ${STEP_MS} ms after its window closed`)),
      STEP_MS,
    );
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      resolve(codeOfEnd(code, signal));
    });
  });
}

const parseTargets = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ type: Schema.String, url: Schema.String })),
);

/**
 * Waits until the window's page has an address. Playwright never reports a page that opens after
 * it attached, so it attaches once the page is there.
 */
export async function windowOpened(address: string, limitMs = STEP_MS): Promise<void> {
  const list = new URL("/json/list", address.replace("ws:", "http:"));
  const signal = AbortSignal.timeout(limitMs);
  try {
    for (;;) {
      const targets = parseTargets(await (await fetch(list, { signal })).json());
      if (targets.some(({ type, url }) => type === "page" && url.startsWith("applycalm:"))) return;
      await setTimeout(100, undefined, { signal });
    }
  } catch (error) {
    if (!signal.aborted) throw error;
    throw new Error(`The app opened no window in ${limitMs} ms`, { cause: error });
  }
}

/** Attaches to the app's first window, answers its screen's name and closes the window. */
async function firstScreen(address: string): Promise<string> {
  await windowOpened(address);
  const browser = await chromium.connectOverCDP(address, { timeout: STEP_MS });
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((opened) => opened.url().startsWith("applycalm:"));
  if (page === undefined) throw new Error("Playwright found no window of the app");
  const screen = page.locator("[data-screen]");
  await screen.waitFor({ state: "visible", timeout: STEP_MS });
  const name = await screen.getAttribute("data-screen");
  // Closing its window ends the app on every system, so what a person's quit does runs too.
  await page.evaluate(() => {
    window.setTimeout(() => window.close());
  });
  return name ?? "";
}

/** Starts `program` once, and fails unless its first window loads and the app then ends well. */
export async function startOnce(
  program: string,
  env: Readonly<NodeJS.ProcessEnv> = process.env,
): Promise<string> {
  const child = spawn(program, ["--remote-debugging-port=0"], {
    stdio: ["ignore", "ignore", "pipe"],
    env,
  });
  try {
    const screen = await firstScreen(await devTools(child));
    const code = await ended(child);
    if (code !== 0) throw new Error(`The app ended with ${String(code)}`);
    return screen;
  } finally {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
}
