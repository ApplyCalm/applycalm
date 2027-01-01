// What the crash tests share: ending the process of one page of the app over its DevTools port, as
// a real crash ends it, and reaching the page once it is back. Playwright gives up on a page that
// crashed, so the way back is a connection of its own.
import assert from "node:assert/strict";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { Schema } from "effect";
import { type Browser, chromium, type Page } from "playwright-core";
import { freshFolder, STEP_MS } from "./app.ts";
import { until } from "./until.ts";

const readTargets = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({
      type: Schema.String,
      url: Schema.String,
      webSocketDebuggerUrl: Schema.optionalKey(Schema.String),
    }),
  ),
);
const readMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optionalKey(Schema.Number),
      method: Schema.optionalKey(Schema.String),
      result: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
const isLoaded = Schema.is(
  Schema.Struct({ result: Schema.Struct({ value: Schema.Literal("complete") }) }),
);

/** The app's DevTools address, which Chromium writes in its data folder. */
function devTools(userData: string): string {
  const [port] = readFileSync(join(userData, "DevToolsActivePort"), "utf8").split("\n");
  return `http://127.0.0.1:${String(port)}`;
}

const isApp = (url: string) => url.startsWith("applycalm://");

/** What DevTools shows of the app on `userData`: its windows, tabs and workers. */
const targetsOf = async (userData: string) =>
  readTargets(await fetch(`${devTools(userData)}/json/list`).then((answer) => answer.json()));

/** Whether the app's own window is open, as DevTools tells it. It fails once the app has left. */
export const windowIsOpen = async (userData: string): Promise<boolean> =>
  (await targetsOf(userData)).some(({ url }) => isApp(url));

/** The DevTools connection of the page at an address `is` takes, with the events it hears. */
async function connected(userData: string, is: (url: string) => boolean) {
  const targets = await targetsOf(userData);
  const target = targets.find(({ type, url }) => type !== "worker" && is(url));
  if (target?.webSocketDebuggerUrl === undefined) throw new Error("No page of the app is there");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const heard: string[] = [];
  const answers = new Map<number, unknown>();
  socket.addEventListener("message", (event) => {
    const { id, method, result } = readMessage(String(event.data));
    if (method !== undefined) heard.push(method);
    if (id !== undefined) answers.set(id, result);
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", () => reject(new Error("DevTools refused the page")));
  });
  let sent = 0;
  const send = (method: string, params: object = {}) => {
    socket.send(JSON.stringify({ id: (sent += 1), method, params }));
    return sent;
  };
  /** The answer to `method`, or undefined when Chromium refuses it, as for a page that crashed. */
  const ask = async (method: string, params: object) => {
    const id = send(method, params);
    await until(`answer to ${method}`, () => answers.has(id) || undefined);
    return answers.get(id);
  };
  send("Inspector.enable");
  const isWhole = async () =>
    isLoaded(await ask("Runtime.evaluate", { expression: "document.readyState" })) || undefined;
  const times = (method: string) => heard.filter((one) => one === method).length;
  return { send, isWhole, times, close: () => socket.close() };
}

/** Crashes the page at an address `is` takes, and ends once Chromium says that it crashed. */
export async function crash(userData: string, is: (url: string) => boolean): Promise<void> {
  const page = await connected(userData, is);
  try {
    page.send("Page.crash");
    await until("crash", () => page.times("Inspector.targetCrashed") > 0 || undefined);
  } finally {
    page.close();
  }
}

/** The processor time each page's process took so far, by the process. */
async function timesOfPages(app: Page): Promise<ReadonlyMap<number, number>> {
  const session = await app.context().browser()?.newBrowserCDPSession();
  assert.ok(session !== undefined);
  const { processInfo } = await session.send("SystemInfo.getProcessInfo");
  await session.detach();
  const pages = processInfo.filter(({ type }) => type === "renderer");
  return new Map(pages.map(({ id, cpuTime }) => [id, cpuTime]));
}

/**
 * Ends the process of every page but the app's own `page`, as the system does. Chromium refuses
 * `Page.crash` while a form waits to leave a page, which keeps no real crash away. It names no
 * page's process, so the app's page works for a moment to show which one is its own.
 */
export async function endTabs(page: Page): Promise<void> {
  const before = await timesOfPages(page);
  await page.evaluate(() => {
    const end = performance.now() + 1_000;
    while (performance.now() < end);
  });
  const after = await timesOfPages(page);
  const worked = [...after].map(([id, time]) => ({ id, time: time - (before.get(id) ?? time) }));
  const [own, ...others] = worked.toSorted((a, b) => b.time - a.time);
  assert.ok(own !== undefined && others.length > 0);
  for (const { id } of others) process.kill(id, "SIGKILL");
}

/** Crashes the app's own page `times` times, each once it came back from the one before. */
export async function crashWindow(userData: string, times = 1): Promise<void> {
  const page = await connected(userData, isApp);
  const once = async (left: number): Promise<void> => {
    const back = page.times("Inspector.targetReloadedAfterCrash");
    page.send("Page.crash");
    if (left === 1) return;
    await until(
      "return of the window",
      () => page.times("Inspector.targetReloadedAfterCrash") > back || undefined,
    );
    // Chromium refuses the next crash while the page still loads.
    await until("whole page", page.isWhole);
    await once(left - 1);
  };
  try {
    await once(times);
    await until("last crash", () => page.times("Inspector.targetCrashed") >= times || undefined);
  } finally {
    page.close();
  }
}

/** The address of each page the app on `userData` holds, its window's own first page included. */
export async function pagesIn(userData: string): Promise<string[]> {
  const list = await fetch(`${devTools(userData)}/json/list`).then((answer) => answer.json());
  return readTargets(list).flatMap(({ type, url }) => (type === "page" ? [url] : []));
}

/** Whether the page at an address `is` takes has loaded, and undefined while it is not there. */
export async function loaded(
  userData: string,
  is: (url: string) => boolean,
): Promise<true | undefined> {
  const list = await fetch(`${devTools(userData)}/json/list`).then((answer) => answer.json());
  if (!readTargets(list).some(({ url }) => is(url))) return undefined;
  const page = await connected(userData, is);
  try {
    return await page.isWhole();
  } finally {
    page.close();
  }
}

/** The page at an address `is` takes, once it is back, on a connection that `close` ends. */
async function again(userData: string, is: (url: string) => boolean) {
  const open = (browser: Browser): Page | undefined =>
    browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((page) => is(page.url()));
  // Playwright waits for good on a page without a process, and holds it as it comes back.
  await until("page again", () => loaded(userData, is));
  const browser = await chromium.connectOverCDP(devTools(userData), { timeout: STEP_MS });
  const page = open(browser);
  assert.ok(page !== undefined);
  return { page, close: () => browser.close() };
}

/** The app's page once it is back after a crash. */
export async function windowAgain(userData: string) {
  const back = await again(userData, isApp);
  // Playwright holds a page in the light look unless told not to, as startApp does.
  await back.page.emulateMedia({ colorScheme: null });
  return back;
}

/** The tab's page at `address` once it is back after a crash. */
export const tabAgain = (userData: string, address: string) =>
  again(userData, (url) => url === address);

/** What the app logged, taken away from its folder so that its close finds no flaw there. */
export function takeLog(userData: string, name: string): string {
  const log = join(userData, "logs", "errors.log");
  if (!existsSync(log)) return "";
  const kept = join(freshFolder(`${name}-log`), "errors.log");
  renameSync(log, kept);
  return readFileSync(kept, "utf8");
}

/** The notice above every pane. */
export const notice = (page: Page) => page.locator('[data-part="error-notice"]');
