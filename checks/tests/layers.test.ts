import assert from "node:assert/strict";
import { test } from "node:test";
import { findLayerFaults } from "../layers.ts";

const EXPORTS = new Map<string, ReadonlySet<string>>([
  ["@applycalm/core", new Set(["./applications", "./storage"])],
  ["@applycalm/ui", new Set(["."])],
]);

void test("accepts valid declared package exports and keeps Electron out of non-Electron packages", () => {
  const findings = findLayerFaults(
    [
      {
        path: "packages/core/src/a.ts",
        text: `import { Effect } from "effect";`,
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

void test("refuses Electron in core, undeclared package subpaths, and cross-package relative imports", () => {
  const findings = findLayerFaults(
    [
      {
        path: "packages/core/src/bad.ts",
        text: `import { app } from "electron";`,
      },
      {
        path: "apps/desktop/src/main/deep.ts",
        text: `import { x } from "@applycalm/core/src/storage";`,
      },
      {
        path: "packages/harness-bridge/src/escape.ts",
        text: `import { y } from "../../core/src/storage.ts";`,
      },
    ],
    EXPORTS,
  );
  assert.equal(findings.length, 3);
  assert.match(findings[0]?.message ?? "", /electron/i);
  assert.match(findings[1]?.message ?? "", /@applycalm\/core\/src\/storage/);
  assert.match(findings[2]?.message ?? "", /\.\.\/\.\.\/core\/src\/storage\.ts/);
});
