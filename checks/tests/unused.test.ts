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

void test("a path names the file it ends with, and none of the same name elsewhere", () => {
  const text = "export default () => {};";
  const files = [
    file("packages/core/src/pi/prompt.ts", text),
    file("packages/ui/src/prompt.ts", text),
  ];
  const named = (path: string) =>
    unused(...files, file("apps/desktop/scripts/build.ts", `const entry = ${path};`));
  const spare = 'packages/ui/src/prompt.ts Nothing uses "default".';
  for (const path of [
    '"packages/core/src/pi/prompt.ts"',
    '"../../../packages/core/src/pi/prompt.ts"',
    '"src/pi/prompt.ts"',
    "`${root}/src/pi/prompt.ts`",
  ])
    assert.deepEqual(named(path), [spare], path);
  assert.deepEqual(named('"prompt.ts"'), []);
});

void test("a package whose exports are one path has that file for its entry", () => {
  const text = JSON.stringify({ name: "@applycalm/ui", exports: "./src/index.ts" });
  assert.deepEqual(
    [...entriesOf([{ path: "packages/ui/package.json", text }])],
    [["@applycalm/ui", "packages/ui/src/index.ts"]],
  );
});

const namesOf = (line: string) =>
  unused(file("packages/core/src/a.ts", line)).map((fault) => /"(.*)"/.exec(fault)?.[1]);

void test("each name one declaration exports is read", () => {
  assert.deepEqual(
    namesOf("export const a = f(1, b2), b: Map<string, number> = new Map(), c = 2;"),
    ["a", "b", "c"],
  );
  assert.deepEqual(namesOf("export const [a, , b = other] = f(), c = 1;"), ["a", "b", "c"]);
  assert.deepEqual(namesOf("export const { a, b: c, ...d } = f();"), ["a", "c", "d"]);
  assert.deepEqual(namesOf("export const f = <A, B = string>(a: A, b = 1) => a;\nconst z = 1;"), [
    "f",
  ]);
});

void test("a default, a key and a comparison add no name, and hide none after them", () => {
  assert.deepEqual(namesOf("export const { port = config.fallback, a: { b = c } } = f();"), [
    "port",
    "b",
  ]);
  assert.deepEqual(namesOf("export const [a = f(1, spare)] = items;"), ["a"]);
  assert.deepEqual(namesOf("export const { [KEY]: value } = f();"), ["value"]);
  assert.deepEqual(namesOf("export const small = (n: number) => n < 10, b = 1;"), ["small", "b"]);
  assert.deepEqual(namesOf("export const a = new Map<string, b2>(), c: Record<d, e> = {};"), [
    "a",
    "c",
  ]);
  assert.deepEqual(namesOf("export let a = 1, b;"), ["a", "b"]);
  assert.deepEqual(namesOf("export const f = (c: A): Map<B, string> => c, g = 1;"), ["f", "g"]);
});

void test("a comma inside a type parts no names, wherever the type stands", () => {
  assert.deepEqual(namesOf("export const { a }: Record<string, b2> = f(), c = 1;"), ["a", "c"]);
  for (const type of ["Map<B, b2> | undefined", "Map<B, b2>[]", "Map<B, b2> & C"])
    assert.deepEqual(namesOf(`export const f = (c: A): ${type} => c, g = 1;`), ["f", "g"], type);
  assert.deepEqual(namesOf("export const a = {} satisfies Record<string, b2>, b = 1;"), ["a", "b"]);
  assert.deepEqual(namesOf("export const a = n < 1, b = m > (n);"), ["a", "b"]);
});
