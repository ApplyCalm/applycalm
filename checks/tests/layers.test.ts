import assert from "node:assert/strict";
import { test } from "node:test";
import { findLayerFaults, readPackageExports } from "../layers.ts";

const EXPORTS = readPackageExports([
  {
    path: "packages/core/package.json",
    text: JSON.stringify({
      name: "@applycalm/core",
      exports: { "./applications": "./src/applications.ts", "./storage": "./src/storage.ts" },
    }),
  },
  {
    path: "packages/ui/package.json",
    text: JSON.stringify({ name: "@applycalm/ui", exports: "./src/index.ts" }),
  },
  {
    path: "packages/private-pkg/package.json",
    text: JSON.stringify({ name: "@applycalm/private-pkg" }),
  },
]);

void test("accepts valid declared exports and ignores strings mentioning from 'electron'", () => {
  const findings = findLayerFaults(
    [
      {
        path: "packages/core/src/a.ts",
        text: `export const msg = "copied from 'electron'";\nimport { Effect } from "effect";`,
      },
      {
        path: "apps/desktop/src/main/x.ts",
        text: `import { app } from "electron";\nimport { storageLayer } from "@applycalm/core/storage";\nimport { Button } from "@applycalm/ui";`,
      },
    ],
    EXPORTS,
  );
  assert.deepEqual(findings, []);
});

void test("refuses electron side-effect/subpath/dynamic/require imports, undeclared subpaths, and relative escapes", () => {
  const findings = findLayerFaults(
    [
      {
        path: "packages/core/src/side.ts",
        text: `import "electron";\nimport { Effect } from "effect";`,
      },
      {
        path: "packages/core/src/subpath.ts",
        text: `import { app } from "electron/main";`,
      },
      {
        path: "packages/new-pkg/src/dyn.ts",
        text: `export const a = 1;\nconst e = await import("electron");\nexport { b } from "./b.ts";`,
      },
      {
        path: "packages/core/src/req.ts",
        text: `const e = require("electron");`,
      },
      {
        path: "apps/desktop/src/main/deep.ts",
        text: `import { x } from "@applycalm/private-pkg/src/secret";`,
      },
      {
        path: "packages/harness-bridge/src/escape.ts",
        text: `import { y } from "../../core/src/storage.ts";`,
      },
    ],
    EXPORTS,
  );
  assert.equal(findings.length, 6);
  assert.match(findings[0]?.message ?? "", /electron/);
  assert.match(findings[1]?.message ?? "", /electron\/main/);
  assert.match(findings[2]?.message ?? "", /electron/);
  assert.match(findings[3]?.message ?? "", /electron/);
  assert.match(findings[4]?.message ?? "", /@applycalm\/private-pkg\/src\/secret/);
  assert.match(findings[5]?.message ?? "", /\.\.\/\.\.\/core\/src\/storage\.ts/);
});

const importFaults = (specifier: string) =>
  findLayerFaults(
    [{ path: "apps/desktop/src/renderer/a.ts", text: `import Worker from "${specifier}";` }],
    EXPORTS,
  ).length;

void test("what a bundler reads after a question mark is no part of the entry", () => {
  assert.equal(importFaults("@applycalm/core/storage?worker"), 0);
  assert.equal(importFaults("@applycalm/core/secret?worker"), 1);
});
