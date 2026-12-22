import assert from "node:assert/strict";
import { test } from "node:test";
import { entriesOf, findUnusedDependencies, findUnusedExports } from "../unused.ts";

const CORE = {
  path: "packages/core/package.json",
  text: JSON.stringify({ name: "@applycalm/core", exports: { "./runs": "./src/runs.ts" } }),
};
const file = (path: string, ...lines: string[]) => ({ path, text: lines.join("\n") });
const unused = (...files: { path: string; text: string }[]) =>
  findUnusedExports(files, entriesOf([CORE])).map(
    ({ file: path, message }) => `${path} ${message}`,
  );

void test("an export another file imports passes, however it is imported", () => {
  const source = file(
    "packages/core/src/runs.ts",
    "export const a = 1;",
    "export async function b() {}",
    "export type C = string;",
    "export interface D {}",
    "const e = 2;",
    "export { e as renamed };",
  );
  const user = file(
    "apps/desktop/src/main/x.ts",
    'import { a, b as other, type C } from "@applycalm/core/runs";',
    'import type { D } from "@applycalm/core/runs";',
    'export { renamed } from "@applycalm/core/runs";',
    "export const z = other(a);",
  );
  assert.deepEqual(unused(source, user), [
    'apps/desktop/src/main/x.ts Nothing uses "renamed".',
    'apps/desktop/src/main/x.ts Nothing uses "z".',
  ]);
});

void test("a namespace, a dynamic import and a worker's address take every export", () => {
  const source = file("packages/core/src/a.ts", "export const one = 1;", "export const two = 2;");
  for (const line of [
    'import * as all from "./a.ts";',
    'const all = await import("./a.ts");',
    'export * from "./a.ts";',
  ])
    assert.deepEqual(unused(source, file("packages/core/src/b.ts", line)), [], line);
});

void test("an export nothing uses is refused, and one its own file uses is not", () => {
  const source = file(
    "packages/core/src/a.ts",
    "// planted is named in this comment alone.",
    "export const planted = 1;",
    'export const NAMED = "x";',
    "const words = `${NAMED}`;",
  );
  assert.deepEqual(unused(source), ['packages/core/src/a.ts Nothing uses "planted".']);
});

void test("a quote inside a pattern hides no export after it", () => {
  const source = file(
    "packages/core/src/a.ts",
    String.raw`const SAFE = /^[a-z'*+\-]+$/;`,
    "export const planted = SAFE;",
  );
  assert.deepEqual(unused(source), ['packages/core/src/a.ts Nothing uses "planted".']);
});

void test("a re-export is no use of its own name, and its path is none either", () => {
  assert.deepEqual(
    unused(
      file("packages/ui/src/Planted.tsx", "export function Planted() {}"),
      file("packages/ui/src/index.ts", 'export { Planted } from "./Planted.tsx";'),
    ),
    ['packages/ui/src/index.ts Nothing uses "Planted".'],
  );
});

void test("the marks of a comment inside a string hide no use", () => {
  const source = file(
    "packages/core/src/a.ts",
    "export const A = 1;",
    'const accept = "*/*";',
    "const u = A + 1;",
    "/** Doc. */",
  );
  assert.deepEqual(unused(source), []);
});

void test("the same name in another file does not count as a use", () => {
  assert.deepEqual(
    unused(
      file("packages/core/src/a.ts", "export const same = 1;"),
      file("packages/core/src/b.ts", "const same = 2;", "void same;"),
    ),
    ['packages/core/src/a.ts Nothing uses "same".'],
  );
});

void test("a default export passes when another file names its path", () => {
  const plugin = file("packages/core/src/plugin.ts", "export default () => {};");
  assert.deepEqual(unused(plugin), ['packages/core/src/plugin.ts Nothing uses "default".']);
  const build = file("apps/desktop/scripts/build.ts", 'const entry = "src/plugin.ts";');
  assert.deepEqual(unused(plugin, build), []);
});

void test("an import of a helper is no use of the same file's default export", () => {
  const plugin = file(
    "packages/core/src/plugin.ts",
    "export const helper = 1;",
    "export default () => {};",
  );
  const user = (line: string) => file("packages/core/tests/plugin.test.ts", line);
  const spare = ['packages/core/src/plugin.ts Nothing uses "default".'];
  assert.deepEqual(unused(plugin, user('import { helper } from "../src/plugin.ts";')), spare);
  assert.deepEqual(unused(plugin, user('export { helper } from "../src/plugin.ts";')), spare);
  assert.deepEqual(unused(plugin, user('import main, { helper } from "../src/plugin.ts";')), []);
});

const peersOf = (_folder: string, name: string) => (name === "sdk" ? ["zod"] : []);

void test("a dependency no file names is refused, unless another one asks for it", () => {
  const manifest = {
    path: "packages/core/package.json",
    text: JSON.stringify({
      dependencies: { effect: "1.0.0", sdk: "1.0.0", zod: "1.0.0", planted: "1.0.0" },
      devDependencies: { "@types/node": "1.0.0" },
    }),
  };
  const source = file(
    "packages/core/src/a.ts",
    'import { Effect } from "effect/Effect";',
    'import "sdk";',
    "// This is planted here.",
  );
  const other = file("packages/ui/src/a.ts", 'import "planted";');
  assert.deepEqual(
    findUnusedDependencies([manifest, source, other], peersOf).map(({ message }) => message),
    ['Nothing in the package names "planted".'],
  );
});
