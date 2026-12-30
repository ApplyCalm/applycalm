// The notice of an error nothing catches shows in the dev build too, whose React runs each effect
// twice on purpose (StrictMode). The page comes from Vite's dev server, as `bun run desktop:dev`
// serves it. The packaged build's React runs each once, so errors.e2e.ts cannot see this.
import assert from "node:assert/strict";
import { basename, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  STEP_MS,
  startDevApp,
  watchFront,
} from "./app.ts";
import { plantOffLine } from "./plants.ts";

const desktop = fileURLToPath(new URL("../..", import.meta.url));
const neverInFront = watchFront();
let server: ViteDevServer | undefined;
let app: RunningApp | undefined;
let origin = "";
let userData = "";

before(async () => {
  // Vite takes the next free port when its own is taken.
  const serving = await createServer({
    configFile: join(desktop, "vite.config.ts"),
    root: join(desktop, "src", "renderer"),
    server: { host: "127.0.0.1" },
    logLevel: "warn",
  });
  server = serving;
  await serving.listen();
  const address = serving.resolvedUrls?.local[0];
  if (address === undefined) throw new Error("Vite's dev server gave no address");
  origin = new URL(address).origin;
  userData = freshFolder("errors-dev");
  freshFolder(`${basename(userData)} Dev`);
  app = await startDevApp(userData, origin, { APPLYCALM_FAIL: "moves" });
}, LIMIT);

after(async () => {
  // A close that fails on a logged error still lets the server go, or the file would run on.
  try {
    await app?.close();
  } finally {
    await server?.close();
  }
}, LIMIT);

void test(
  "in the dev build, an error nothing catches shows, Dismiss hides it, and the next shows",
  LIMIT,
  async () => {
    const page = app?.page;
    assert.ok(page !== undefined);
    const notice = page.locator('[data-part="error-notice"]');
    const log = join(`${userData} Dev`, "logs", "errors.log");
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    await page.goto(`${origin}/index.html#settings`);
    await shown(notice.filter({ hasText: log }), { timeout: STEP_MS });
    await notice.getByRole("button").last().click();
    await shown(notice, { state: "detached", timeout: STEP_MS });
    await page.goto(`${origin}/index.html#applications`);
    await shown(notice.filter({ hasText: log }), { timeout: STEP_MS });
    neverInFront();
  },
);

void test("the dev build's page is reviewed as the built app's is", LIMIT, async () => {
  const page = app?.page;
  assert.ok(page !== undefined);
  await page.evaluate(plantOffLine);
  await assert.rejects(
    shown(page.locator("#planted"), { timeout: STEP_MS }),
    /"Saffron Pay" at .*off one line/,
  );
});
