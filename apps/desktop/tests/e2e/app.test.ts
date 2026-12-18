import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { assertNoErrorsLogged, assertNoShaderData, bundleIdIn, pageLoading } from "./app.ts";

void test("empty shader files are allowed but a populated Ganesh cache fails the check", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-shaders-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const cache = join(root, "GrShaderCache");
  mkdirSync(cache);
  const file = join(cache, "data_1");
  writeFileSync(file, "");
  assertNoShaderData(root);
  writeFileSync(file, "shader");
  assert.throws(() => assertNoShaderData(root), /data_1/);
});

const shown = (line: string) =>
  `[ NULL ]  ASN:0x0-0x15778763: (in front) \n    ${line}\n    bundle path=[ NULL ] \n`;

void test("the front app's bundle ID is read from lsappinfo's answer", () => {
  assert.equal(
    bundleIdIn(shown('bundleID="com.applycalm.desktop.test"')),
    "com.applycalm.desktop.test",
  );
});

// The sampler asks twice: which app is in front, then its bundle ID. An app can quit in between.
void test("an app with no bundle ID, or one that quit before the second question, is no app of ours", () => {
  assert.equal(bundleIdIn(shown("bundleID=[ NULL ]")), "");
  assert.equal(bundleIdIn(""), "");
});

const target = (method: string, type: string, url: string) =>
  JSON.stringify({ method, params: { targetInfo: { type, targetId: "24587F53", url } } });

// DevTools announces the window's page with no address, then its address once it loads the app's
// page. Playwright attached in between, under load, and then reported no page.
void test("the window's page counts once DevTools gives it an address, not when it is announced", () => {
  assert.equal(pageLoading(target("Target.targetCreated", "page", "")), false);
  assert.equal(pageLoading(target("Target.targetCreated", "page", "about:blank")), false);
  assert.equal(
    pageLoading(target("Target.targetInfoChanged", "page", "applycalm://app/index.html")),
    true,
  );
  assert.equal(
    pageLoading(target("Target.targetCreated", "page", "http://127.0.0.1:5199/index.html")),
    true,
  );
  assert.equal(
    pageLoading(target("Target.targetInfoChanged", "worker", "applycalm://app/index.html")),
    false,
  );
  assert.equal(pageLoading(JSON.stringify({ id: 1, result: {} })), false);
});

// The app goes on after an error nothing caught (ARCHITECTURE §9), so a test sees it in the log.
void test("an app whose main process logged an error fails its test, with the log in the message", () => {
  const userData = mkdtempSync(join(tmpdir(), "applycalm-logged-"));
  after(() => rmSync(userData, { recursive: true, force: true }));
  assert.doesNotThrow(() => assertNoErrorsLogged(userData));
  mkdirSync(join(userData, "logs"));
  writeFileSync(join(userData, "logs", "errors.log"), "2026-12-04T11:14:03.120Z start\nError: x\n");
  assert.throws(() => assertNoErrorsLogged(userData), /Error: x/);
});
