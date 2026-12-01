import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { assetPath } from "../../src/main/asset-path.ts";

const root = join("/opt", "applycalm", "renderer");

void test("a file under the root is served from the root", () => {
  assert.equal(assetPath(root, "/assets/index.js"), join(root, "assets", "index.js"));
});

void test("the root itself is the page", () => {
  assert.equal(assetPath(root, "/"), join(root, "index.html"));
  assert.equal(assetPath(root, ""), join(root, "index.html"));
});

void test("a path that leaves the root is refused, written plainly or encoded", () => {
  assert.equal(assetPath(root, "/../secret.txt"), undefined);
  assert.equal(assetPath(root, "/assets/%2e%2e/%2e%2e/secret.txt"), undefined);
  assert.equal(assetPath(root, "/..%2fsecret.txt"), undefined);
});

void test("a path that is not valid percent-encoding is refused", () => {
  assert.equal(assetPath(root, "/%E0%A4%A"), undefined);
});
