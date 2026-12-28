import assert from "node:assert/strict";
import { test } from "node:test";
import { findPageImportFaults } from "../page-imports.ts";

const CORE = {
  path: "packages/core/package.json",
  text: JSON.stringify({
    name: "@applycalm/core",
    exports: { "./looks": "./src/looks.ts", "./stages": "./src/stages.ts" },
  }),
};
const LOOKS = {
  path: "packages/core/src/looks.ts",
  text: 'export { STAGES } from "./stages.ts";\nimport { keep } from "./disk.ts";',
};
const DISK = { path: "packages/core/src/disk.ts", text: 'import { rmSync } from "node:fs";' };
const STAGES = { path: "packages/core/src/stages.ts", text: "export const STAGES = [];" };
const screen = (text: string) => ({ path: "apps/desktop/src/renderer/Screen.tsx", text });
const shared = (text: string) => ({ path: "apps/desktop/src/shared/find.ts", text });
const faultsOf = (...pages: { readonly path: string; readonly text: string }[]) =>
  findPageImportFaults([...pages, LOOKS, DISK, STAGES], [CORE]);

void test("refuses a module of Node behind the page's imports, and names the way to it", () => {
  const faults = faultsOf(
    screen('import { find } from "../shared/find.ts";'),
    shared('import { STAGES } from "@applycalm/core/looks";'),
  );
  assert.deepEqual(
    faults.map(({ file }) => file),
    [DISK.path],
  );
  assert.match(
    faults[0]?.message ?? "",
    /"node:fs".*Screen\.tsx > .*find\.ts > .*looks\.ts > .*disk\.ts/,
  );
});

void test("refuses one in the page itself, with no prefix, or loaded later", () => {
  assert.equal(faultsOf(screen('import { join } from "path";')).length, 1);
  assert.equal(faultsOf(screen('const looks = await import("@applycalm/core/looks");')).length, 1);
  // The compiler keeps the import of a file whose names are types, so the page loads the file.
  assert.equal(faultsOf(screen('import { type Look } from "@applycalm/core/looks";')).length, 1);
});

void test("follows a worker the page starts", () => {
  for (const worker of [
    'new Worker(new URL("@applycalm/core/looks", import.meta.url), { type: "module" });',
    'import Looks from "@applycalm/core/looks?worker";',
  ])
    assert.deepEqual(
      faultsOf(screen(worker)).map(({ file }) => file),
      [DISK.path],
    );
});

void test("refuses an import of the project's own code it cannot follow", () => {
  for (const text of [
    'import { find } from "../shared/find";',
    'import { find } from "../shared/find.js";',
    'import { gone } from "@applycalm/core/gone";',
  ])
    assert.match(faultsOf(screen(text), shared(""))[0]?.message ?? "", /names no file/);
  assert.deepEqual(faultsOf(screen('import "./styles.css";\nimport ar from "./ar.json";')), []);
});

void test("allows a file with nothing of Node, a type alone, and what no page loads", () => {
  const clean = screen(
    'import type { Look } from "@applycalm/core/looks";\nexport type { Kept } from "@applycalm/core/looks";\nimport { STAGES } from "@applycalm/core/stages";\nimport { useState } from "react";',
  );
  const after = screen(
    'export interface Row { id: number }\nimport type { Look } from "@applycalm/core/looks";',
  );
  assert.deepEqual(faultsOf(after), []);
  const main = { path: "apps/desktop/src/main/main.ts", text: 'import "node:fs";' };
  assert.deepEqual(faultsOf(clean, main), []);
});
