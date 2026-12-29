import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, test } from "node:test";
import { atTestEnd } from "./at-test-end.ts";

const electron: unknown = createRequire(join(import.meta.dirname, "../../package.json"))(
  "electron",
);
const ended: string[] = [];

// Some files share one app, which a hook starts before their first test.
before(() => atTestEnd(() => void ended.push("the app of all tests")));

void test("what a test opened stays open while it runs", async () => {
  atTestEnd(async () => {
    await Promise.resolve();
    ended.push("the app");
  });
  await Promise.resolve();
  assert.deepEqual(ended, []);
});

void test("and has ended before the next test begins", () => {
  assert.deepEqual(ended, ["the app"]);
});

let step = Promise.resolve("");
const over = Promise.withResolvers<void>();

void test("a test leaves a step behind", () => {
  atTestEnd(() => undefined);
  step = over.promise.then(() => {
    try {
      atTestEnd(() => undefined);
      return "opened";
    } catch (error) {
      return String(error);
    }
  });
});

void test("which opens nothing once that test is over, in either runner", async () => {
  over.resolve();
  assert.match(await step, /No test is at work/);
});

/** A test that fails or runs past its time, with two ends that fail and then one more. */
const FAILING = (body: string) => `
import { before, test } from "node:test";
import { atTestEnd } from ${JSON.stringify(join(import.meta.dirname, "at-test-end.ts"))};
before(() => atTestEnd(() => console.log("the app of all tests ends")));
void test("fails", { timeout: 300 }, async () => {
  atTestEnd(() => console.log("the phone is let go of"));
  atTestEnd(() => { throw new Error("the lock cannot be read"); });
  atTestEnd(() => Promise.reject(new Error("the app is still open")));
  ${body}
});`;

// Bun runs every hook of a test, and Node none after one that failed, so this is asked of Node.
void test(
  "on Electron's Node, everything a failed test opened ends, also after one end that fails",
  { timeout: 60_000 },
  () => {
    if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
    const folder = mkdtempSync(join(tmpdir(), "applycalm-test-end-"));
    atTestEnd(() => rmSync(folder, { recursive: true, force: true }));
    const file = join(folder, "failing.test.ts");
    const said = (body: string) => {
      writeFileSync(file, FAILING(body));
      // A run inside a run would answer the outer one in place of its output.
      const { NODE_TEST_CONTEXT: _outer, ...env } = process.env;
      env["ELECTRON_RUN_AS_NODE"] = "1";
      return spawnSync(electron, ["--test", file], { encoding: "utf8", env });
    };
    const failed = said('throw new Error("the step failed");');
    assert.equal(failed.status, 1);
    assert.match(failed.stdout, /the phone is let go of/);
    assert.match(failed.stdout, /the step failed/);
    const late = said(`
    const held = setTimeout(() => {}, 60_000);
    atTestEnd(() => clearTimeout(held));
    await new Promise(() => {});`).stdout;
    assert.match(late, /test timed out after 300ms/);
    assert.match(late, /the phone is let go of/);
    // A step that goes on after its test opens nothing.
    const left = said(`
    setTimeout(() => {
      try { atTestEnd(() => {}); console.log("opened late"); }
      catch (error) { console.log(error.message); }
    }, 500);
    throw new Error("the step failed");`).stdout;
    assert.match(left, /No test is at work/);
    assert.doesNotMatch(left, /opened late/);
    // What a step opens while the test's ends run still ends.
    const meanwhile = said(`
    atTestEnd(() => atTestEnd(() => console.log("the late app ends")));`).stdout;
    assert.match(meanwhile, /the late app ends/);
    const passed = said("").stdout;
    // What opened last ends first, and the file's own end comes after its tests.
    assert.match(passed, /the phone is let go of[^]*the app of all tests ends/);
    assert.match(passed, /the app is still open[^]*the lock cannot be read/);
  },
);
