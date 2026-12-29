import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { createServer as createPageServer } from "vite";
import {
  assertNoShaderData,
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  shownAt,
  STEP_MS,
  startDevApp,
} from "./app.ts";

// `bun run desktop:dev` loads the page from Vite's dev server. A rebase once dropped the lines
// of main.ts that do so, the window came up empty, and every check passed.
const PAGE = '<!doctype html><title>Dev</title><main data-screen="dev">From the dev server</main>';

let server: Server | undefined;
let origin = "";
let app: RunningApp | undefined;
let userData = "";

before(async () => {
  const serving = createServer((request, answer) => {
    const found = request.url === "/index.html";
    answer.writeHead(found ? 200 : 404, { "content-type": "text/html" });
    answer.end(found ? PAGE : "");
  });
  serving.listen(0, "127.0.0.1");
  await once(serving, "listening");
  const address = serving.address();
  if (address === null || typeof address === "string") throw new Error("The server has no port");
  server = serving;
  origin = `http://127.0.0.1:${address.port}`;
  userData = freshFolder("dev-page");
  // A run before this one left its own dev folder beside the test folder.
  rmSync(`${userData} Dev`, { recursive: true, force: true });
  assert.equal(existsSync(`${userData} Dev`), false);
  app = await startDevApp(userData, origin);
}, LIMIT);

after(async () => {
  // A close that fails on a logged error still lets the server go, or the file would run on.
  try {
    if (app !== undefined) {
      await app.close();
      assertNoShaderData(`${userData} Dev`);
    }
  } finally {
    const serving = server;
    if (serving !== undefined) await promisify(serving.close.bind(serving))();
  }
}, LIMIT);

void test("a dev build loads its page from the dev server on this machine", LIMIT, async () => {
  const page = app?.page;
  assert.ok(page !== undefined);
  // A design flaw fails the wait below on its own words, so the address is waited for first.
  await shownAt(page, `${origin}/index.html`, { timeout: STEP_MS });
  await shown(page.locator('[data-screen="dev"]'), { timeout: STEP_MS });
});

void test("a dev build keeps its data in a folder of its own", LIMIT, () => {
  assert.ok(existsSync(`${userData} Dev`), "the dev build's data folder");
});

// Vite serves each file whole, with nothing dropped as a build does. On 2026-12-27 a screen began to
// import a file that writes to the disk: the build left that part out, and the dev window was empty.
void test("the app's own page draws from Vite's dev server", LIMIT, async () => {
  const desktop = join(import.meta.dirname, "../..");
  const data = freshFolder("dev-page-own");
  rmSync(`${data} Dev`, { recursive: true, force: true });
  const vite = await createPageServer({
    configFile: join(desktop, "vite.config.ts"),
    root: join(desktop, "src/renderer"),
    cacheDir: join(data, "vite"),
    logLevel: "silent",
    server: { host: "127.0.0.1", watch: null },
  });
  try {
    await vite.listen();
    const address = vite.resolvedUrls?.local[0];
    assert.ok(address !== undefined);
    const own = await startDevApp(data, address);
    try {
      await shown(own.page.getByRole("navigation").first(), { timeout: STEP_MS });
    } finally {
      await own.close();
    }
  } finally {
    await vite.close();
  }
});
