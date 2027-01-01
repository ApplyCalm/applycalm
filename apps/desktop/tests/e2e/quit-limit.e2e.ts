// A quit while Chromium still writes a file of its own (Next 117). A busy Mac gives that write no
// time, and the app stayed open with no window until it got some. Here the write goes into a pipe
// that nobody reads, so it never ends, on a quiet Mac too. Windows and Linux have no such limit, so
// there nothing holds the write and the app ends by itself.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts quit-limit
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { constants, readdirSync, rmSync } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { LIMIT_S } from "../../src/main/limit-end.ts";
import { freshFolder, LIMIT, type RunningApp, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const LIMITED = process.platform === "darwin";

/** The file in `userData` that Electron keeps the window's compiled preload script in. */
function preloadCache(userData: string): string {
  const folder = join(userData, "Code Cache", "electron-preload");
  const [name, ...more] = readdirSync(folder);
  assert.ok(name !== undefined && more.length === 0, "one compiled preload script");
  return join(folder, name);
}

/** Runs `work` while a pipe that nobody reads stands in place of the file at `path`. */
async function withPipeAt(path: string, work: () => Promise<void>): Promise<void> {
  rmSync(path);
  execFileSync("mkfifo", [path]);
  // The start reads the file first. It waits for a writer, and finds nothing once that one closes.
  const read = open(path, "w").then((pipe) => pipe.close());
  try {
    await work();
  } finally {
    // An app that never came to read it leaves the open above waiting. A reader ends that.
    const end = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    await read;
    await end.close();
    rmSync(path);
  }
}

/** Keeps something on the window's page, quits, and gives the app and the seconds the quit took. */
async function keepsAndQuits(userData: string): Promise<{ app: RunningApp; took: number }> {
  const app = await startApp(userData);
  let asked = 0;
  try {
    await app.page.evaluate(() => localStorage.setItem("quit-limit", "kept"));
  } finally {
    asked = performance.now();
    await app.close();
  }
  return { app, took: (performance.now() - asked) / 1_000 };
}

void test(
  "a quit that Chromium holds open ends at its limit, and keeps what a page kept",
  LIMIT,
  async () => {
    const userData = freshFolder("quit-limit");
    const first = await startApp(userData, { language: "en", appearance: "light" });
    await first.close();
    const quits = async () => {
      const { app, took } = await keepsAndQuits(userData);
      assert.equal(app.endedAtLimit(), LIMITED);
      assert.equal(took >= LIMIT_S, LIMITED, `The quit took ${took.toFixed(1)} s`);
    };
    await (LIMITED ? withPipeAt(preloadCache(userData), quits) : quits());
    const again = await startApp(userData);
    try {
      const kept = await again.page.evaluate(() => localStorage.getItem("quit-limit"));
      assert.equal(kept, "kept");
    } finally {
      await again.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
